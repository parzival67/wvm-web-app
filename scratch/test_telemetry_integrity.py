import struct
import time
from collections import deque
from typing import List, Dict, Optional

# Test packet formats
PACKET_STRUCT_2063 = struct.Struct("<I1024hHQB")
PACKET_SIZE_2063 = struct.calcsize("<I1024hHQB")

SAMPLING_RATE = 26666.666

class MockAggregator:
    def __init__(self):
        self.second_raw_int16 = []
        self.second_start_time = None
        self.session_samples = []
        self.flushed_blocks = []
        
        self.expected_seq = None
        self.reorder_buffer: Dict[int, tuple] = {}
        self.MAX_REORDER_BUF = 16
        self.last_seqs = deque(maxlen=5)
        self.seq_check_bypassed = False
        self.last_hw_ts_us = None
        self.dropped_packet_count = 0
        self.time_offset_us = 1000000000

    def _flush_second_block(self, block_data, block_start, axis, sensitivity):
        self.flushed_blocks.append((len(block_data), block_start, axis))

    def ingest_packet(self, data: bytes):
        unpacked = PACKET_STRUCT_2063.unpack(data)
        seq = unpacked[0]
        raw_samples = list(unpacked[1:1025])
        fs_raw = unpacked[1025]
        timestamp_us = unpacked[1026]
        axis_raw = unpacked[1027]

        def _append_packet(samples_to_add: List[int], ts_us: int):
            self.second_raw_int16.extend(samples_to_add)
            self.session_samples.extend(samples_to_add)
            while len(self.second_raw_int16) >= 26624:
                block_data = self.second_raw_int16[:26624]
                self.second_raw_int16 = self.second_raw_int16[26624:]
                self._flush_second_block(block_data, ts_us, 'Z', 0.000122)

        # Delta check
        if self.last_hw_ts_us is not None:
            hw_delta = timestamp_us - self.last_hw_ts_us
        self.last_hw_ts_us = timestamp_us

        # Constant seq bypass
        self.last_seqs.append(seq)
        if not self.seq_check_bypassed and len(self.last_seqs) == 5:
            if len(set(self.last_seqs)) == 1:
                self.seq_check_bypassed = True

        if self.seq_check_bypassed:
            _append_packet(raw_samples, timestamp_us)
            return

        if self.expected_seq is None:
            self.expected_seq = seq

        diff = (seq - self.expected_seq) & 0xFFFFFFFF
        if diff > 5000 and ((self.expected_seq - seq) & 0xFFFFFFFF) > 5000:
            self.reorder_buffer.clear()
            self.expected_seq = seq
            diff = 0

        if diff == 0:
            _append_packet(raw_samples, timestamp_us)
            self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF

            while self.expected_seq in self.reorder_buffer:
                r_samples, r_ts = self.reorder_buffer.pop(self.expected_seq)
                _append_packet(r_samples, r_ts)
                self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF

        elif diff < 0x80000000:
            if diff < 1000:
                self.reorder_buffer[seq] = (raw_samples, timestamp_us)
                if len(self.reorder_buffer) >= self.MAX_REORDER_BUF:
                    next_avail_seq = min(
                        self.reorder_buffer.keys(),
                        key=lambda k: (k - self.expected_seq) & 0xFFFFFFFF
                    )
                    gap = (next_avail_seq - self.expected_seq) & 0xFFFFFFFF
                    self.dropped_packet_count += gap

                    curr_missing = self.expected_seq
                    while curr_missing != next_avail_seq:
                        missing_ts = (self.last_hw_ts_us or timestamp_us) + 38400
                        _append_packet([0] * 1024, missing_ts)
                        curr_missing = (curr_missing + 1) & 0xFFFFFFFF

                    self.expected_seq = next_avail_seq
                    while self.expected_seq in self.reorder_buffer:
                        r_samples, r_ts = self.reorder_buffer.pop(self.expected_seq)
                        _append_packet(r_samples, r_ts)
                        self.expected_seq = (self.expected_seq + 1) & 0xFFFFFFFF


def create_packet(seq: int, sample_val: int, ts_us: int) -> bytes:
    samples = [sample_val] * 1024
    return PACKET_STRUCT_2063.pack(seq, *samples, 4, ts_us, ord('Z'))


def main():
    print("Testing MockAggregator Telemetry Integrity...")
    agg = MockAggregator()

    # Scenario 1: Normal contiguous packets 0..9
    base_ts = 100000000
    for s in range(10):
        pkt = create_packet(s, s + 1, base_ts + s * 38400)
        agg.ingest_packet(pkt)
    
    assert agg.expected_seq == 10
    assert len(agg.session_samples) == 10 * 1024
    assert agg.dropped_packet_count == 0
    print("  [PASS] Contiguous stream verified (10 packets, 10240 samples).")

    # Scenario 2: Out of order arrival: 12 arrives before 10 and 11
    pkt_12 = create_packet(12, 13, base_ts + 12 * 38400)
    agg.ingest_packet(pkt_12)
    assert 12 in agg.reorder_buffer
    assert len(agg.session_samples) == 10 * 1024  # Not appended yet because 10, 11 missing

    # Now 10 and 11 arrive
    pkt_10 = create_packet(10, 11, base_ts + 10 * 38400)
    agg.ingest_packet(pkt_10)
    pkt_11 = create_packet(11, 12, base_ts + 11 * 38400)
    agg.ingest_packet(pkt_11)

    assert len(agg.reorder_buffer) == 0
    assert agg.expected_seq == 13
    assert len(agg.session_samples) == 13 * 1024
    assert agg.dropped_packet_count == 0
    print("  [PASS] Out-of-order reordering verified (packets 10, 11, 12 correctly sequenced).")

    # Scenario 3: Packet Drop (simulate Wi-Fi loss)
    # Packets 13 is dropped. Packets 14..30 arrive.
    # Buffer should fill to MAX_REORDER_BUF (16), detect gap of 1, pad with 1024 zeros, and proceed!
    for s in range(14, 31):
        pkt = create_packet(s, 100, base_ts + s * 38400)
        agg.ingest_packet(pkt)

    assert agg.dropped_packet_count == 1
    # Check that missing packet 13 was zero-padded
    # Packet 13 corresponds to index 13 * 1024 : 14 * 1024
    padded_slice = agg.session_samples[13 * 1024 : 14 * 1024]
    assert all(x == 0 for x in padded_slice), "Expected missing packet to be all zeros!"
    assert len(agg.session_samples) == 31 * 1024
    print("  [PASS] Dropped packet loss gap detection & zero-padding verified.")

    print(f"Total session samples: {len(agg.session_samples)}")
    print(f"Total 1-second blocks flushed: {len(agg.flushed_blocks)} (expected >= 1)")
    assert len(agg.flushed_blocks) >= 1
    print("\nALL TELEMETRY INTEGRITY CHECKS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    main()
