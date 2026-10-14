# WVM Industrial Condition Monitoring & Predictive Maintenance (PdM) Platform

A web application for industrial condition monitoring, vibration diagnostics, and predictive maintenance (PdM) of manufacturing machines. Built with **React** (Frontend) and **FastAPI** (Backend) on top of a **PostgreSQL / TimescaleDB** time-series database.

---

## 📑 Table of Contents

1. [Product Requirements Document (PRD)](#-product-requirements-document-prd)
2. [Vibration Analysis & Diagnostic Standards](#-vibration-analysis--diagnostic-standards)
3. [System Architecture](#-system-architecture)
4. [Database Schema (PostgreSQL + TimescaleDB)](#-database-schema-postgresql--timescaledb)
5. [Frontend Modules & UI Specifications](#-frontend-modules--ui-specifications)
   - [Module 1: Machine & Sensor Configuration Studio](#module-1-machine--sensor-configuration-studio)
   - [Module 2: 3D Isometric Live Fleet Monitoring](#module-2-3d-isometric-live-fleet-monitoring)
   - [Module 3: Scientific Vibration Analysis & FFT Workstation](#module-3-scientific-vibration-analysis--fft-workstation)
6. [Backend API Reference](#-backend-api-reference)
7. [Installation & Quick Start](#-installation--quick-start)

---

## 📋 Product Requirements Document (PRD)

### 1. Executive Summary
Modern industrial plants require continuous, non-invasive health monitoring of rotating machinery (CNC spindles, motors, gearboxes, pumps, bearings). The WVM Condition Monitoring Platform bridges edge vibration sensors (WVM Nodes) streaming high-frequency (26.6 kHz) raw accelerometer data with an intuitive managerial 3D isometric shopfloor view and deep scientific vibration diagnostics.

### 2. Target Users & Personas
- **Plant Managers & Line Supervisors**: Need high-level visibility of entire shopfloor line health (OK, Warning, Critical, Disconnected) with zero cognitive overload.
- **Maintenance Engineers & Reliability Specialists**: Need detailed time-waveform graphs, FFT spectra, harmonic cursors, bearing fault overlays (BPFO, BPFI, BSF, FTF), and ISO 10816 velocity severity ratings to diagnose root causes before catastrophic failure.
- **System Administrators**: Need easy configuration tools to provision wireless sensor nodes, map them to machine measurement points, define bearing dimensions, and adjust layout coordinates.

### 3. Key Functional Pillars
| Pillar | Functionality |
|---|---|
| **1. Configuration Studio** | Machine management (Name, Type, Line, Controller), Sensor mapping (Device ID / MAC to Checkpoint), Bearing Kinematics ($N$ balls, pitch diameter $D$, ball diameter $d$, contact angle $\theta$, RPM), 3D Isometric floorplan layout coordinates ($U, V$). |
| **2. 3D Isometric Live Overview** | Real-time SVG isometric layout replicating the shopfloor layout. Colored 3D platform bases with alert halos, interactive zoom/pan, high-contrast tooltips, line label badges, summary metric cards, and live parameter feeds (Velocity RMS, Peak Accel, Crest Factor, Kurtosis, ISO Zone). |
| **3. Vibration Analysis Workstation** | Raw time-waveform plotting (up to 26.6 kHz sampling), FFT spectrum with windowing (Hanning, Hamming, Blackman-Harris, Flattop, Rectangular), unit conversions ($g \to \text{mm/s} \to \mu\text{m}$), harmonics order tracking ($1X, 2X, 3X\dots$), sideband cursors ($\Delta f$), bearing defect markers, ISO 10816 severity zones, and automated peak detection. |

---

## 🔬 Vibration Analysis & Diagnostic Standards

### 1. ISO 10816-3 / ISO 20816-1 Vibration Severity Standard
Vibration severity is assessed by integrating raw acceleration ($g$) into broad-band velocity RMS ($\text{mm/s}$) over the frequency range **10 Hz to 1000 Hz**:

$$v_{\text{RMS}} = \sqrt{\frac{1}{T} \int_{0}^{T} v(t)^2 \, dt}$$

#### Severity Zones (Class II: Medium Machines 15 kW to 300 kW):
- **Zone A (Good / Green)**: $\le 1.4\text{ mm/s RMS}$ — Newly commissioned machinery.
- **Zone B (Acceptable / Green-Yellow)**: $1.4 - 2.8\text{ mm/s RMS}$ — Unrestricted long-term continuous operation.
- **Zone C (Unsatisfactory / Amber Warning)**: $2.8 - 4.5\text{ mm/s RMS}$ — Unsatisfactory for long-term continuous operation; maintenance should be scheduled.
- **Zone D (Unacceptable / Red Danger)**: $> 4.5\text{ mm/s RMS}$ — Sufficiently severe to cause machine damage; immediate shutdown.

### 2. Time-Domain Statistical Health Indicators
- **RMS Acceleration ($g\text{ RMS}$)**: Energy content of the vibration signal.
  $$a_{\text{RMS}} = \sqrt{\frac{1}{N} \sum_{i=1}^{N} x_i^2}$$
- **Peak Acceleration ($g\text{ Peak}$)** & **Peak-to-Peak ($g\text{ Pk-Pk}$)**: Maximum shock amplitude.
- **Crest Factor ($CF$)**: Ratio of peak to RMS ($CF = \frac{a_{\text{Peak}}}{a_{\text{RMS}}}$). Spikes indicate early localized impacts.
- **Kurtosis ($K$)**: 4th statistical moment measuring peakedness ($K = \frac{1}{N}\sum \frac{(x_i - \mu)^4}{\sigma^4}$). Normal Gaussian vibration has $K \approx 3.0$. Values $> 3.5$ indicate bearing spalling, micro-cracks, or gear tooth impacts.

### 3. Bearing Kinematic Defect Frequencies (Harris & ISO Formulation)
Given shaft speed $f_r = \frac{\text{RPM}}{60}$, rolling elements $N$, ball diameter $d$, pitch diameter $D$, and contact angle $\theta$:

$$\gamma = \frac{d}{D} \cos(\theta)$$

1. **BPFO (Ball Pass Frequency Outer Race)**:
   $$\text{BPFO} = \frac{N}{2} \cdot f_r \cdot (1 - \gamma)$$
2. **BPFI (Ball Pass Frequency Inner Race)**:
   $$\text{BPFI} = \frac{N}{2} \cdot f_r \cdot (1 + \gamma)$$
3. **BSF (Ball Spin Frequency)**:
   $$\text{BSF} = \frac{D}{2d} \cdot f_r \cdot (1 - \gamma^2)$$
4. **FTF (Fundamental Train Frequency / Cage)**:
   $$\text{FTF} = \frac{1}{2} \cdot f_r \cdot (1 - \gamma)$$

### 4. Spectral Integration for Velocity and Displacement
In the frequency domain, numerical integration is performed directly on FFT complex bins:
- Velocity Spectrum: $V(f) = \frac{A(f)}{2\pi f} \times 9806.65\text{ mm/s}$ (for $f > 2\text{ Hz}$)
- Displacement Spectrum: $D(f) = \frac{A(f)}{(2\pi f)^2} \times 9806.65 \times 1000\ \mu\text{m}$

---

## 🏛️ System Architecture

```text
wvm-web-app/
├── README.md                      # Detailed PRD & Reference
├── MULTI_AGGREGATOR_ARCHITECTURE.md # Multi-Edge Gateway & Distributed Network Architecture
├── backend/                       # FastAPI Server (Python 3.10+)
│   ├── app/
│   │   ├── main.py                # Application entrypoint & CORS middleware
│   │   ├── config.py              # Environment variables & DB settings
│   │   ├── db.py                  # PostgreSQL / TimescaleDB engine & session
│   │   ├── seed_db.py             # Database seeder with realistic shopfloor data
│   │   ├── models/
│   │   │   └── models.py          # SQLAlchemy models (Machine, MasterTable, Checkpoint, TrendMetric, WaveformChunk)
│   │   ├── schemas/               # Pydantic validation schemas
│   │   ├── services/
│   │   │   ├── signal_processing.py # Time-domain metrics & ISO 10816 filter
│   │   │   ├── defect.py          # Bearing kinematic order calculator
│   │   │   └── analysis.py        # Server-side FFT, PSD, and Peak Detection
│   │   └── routers/
│   │       ├── machine.py         # Machine CRUD & line configuration
│   │       ├── master_table.py    # Sensor-to-checkpoint mapping & bearing params
│   │       ├── checkpoint.py      # Checkpoint sessions
│   │       ├── trends.py          # 1 Hz statistical metrics & ISO severity
│   │       ├── waveforms.py       # Raw waveform chunk decompression & samples
│   │       ├── analysis.py        # Deep FFT & spectral analysis endpoints
│   │       ├── defects.py         # Bearing defect frequency calculation
│   │       ├── overview.py        # Isometric shopfloor live state aggregator
│   │       └── devices.py         # Device fleet & scheduler control
│   └── requirements.txt
└── frontend/                      # React 18 + Vite Web Application
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx                # Tab navigation (Live Monitoring, Configuration, Analysis)
        ├── index.css              # Dark/light theme, Manrope & Barlow typography, glassmorphism
        ├── config/
        │   └── isometricConfig.js # Isometric geometry, tile size, origin, color mappings
        ├── services/
        │   ├── api.js             # Axios API client
        │   └── signalProcessor.js # Client-side fast FFT & scientific DSP routines
        ├── components/
        │   ├── Navbar.jsx         # Header with live system clock & page switcher
        │   ├── isometric/         # Isometric SVG engine (3D Bases, Machine Sprites, Labels, Alert Sidebar)
        │   ├── config/            # Sensor Mapping, Bearing Kinematics, Floorplan Coordinator
        │   └── analysis/          # Waveform Canvas, FFT Canvas, Harmonics Cursor, Defect Overlays
        └── pages/
            ├── LiveMonitoringPage.jsx    # 3D Shopfloor + Telemetry Feed
            ├── ConfigurationPage.jsx     # Machine & Sensor Configuration Studio
            └── VibrationAnalysisPage.jsx # Scientific Diagnostic Workstation
```

---

## 🗄️ Database Schema (PostgreSQL + TimescaleDB)

### 1. `machine` (Asset Catalog)
- `id` (PK, Integer)
- `work_center_id` (String) — Line name or shopfloor bay (e.g., `BLOCK`, `CRANK`, `HEAD`)
- `type` (String) — Machine type (e.g., `CNC Milling 5-Axis`, `Grinding Center`)
- `make`, `model`, `year_of_installation`
- `cnc_controller`, `cnc_controller_service`, `remarks`
- `calibration_date`, `calibration_due_date`

### 2. `master_table` (Sensor & Bearing Kinematics Mapping)
- `id` (PK, Integer)
- `machine_id` (FK $\to$ `machine.id`)
- `device_id` (String, Indexed) — Sensor hardware MAC or node identifier (e.g., `WVM_NODE_01`)
- `measurement_point` (String) — Physical checkpoint label (e.g., `Spindle DE (Drive End)`, `Motor NDE`)
- `ball_circle_diameter` ($d$, Float, mm) — Rolling element diameter
- `pitch_circle_diameter` ($D$, Float, mm) — Bearing pitch diameter
- `no_of_balls` ($N$, Integer) — Number of rolling elements
- `angle` ($\theta$, Float, deg) — Contact angle
- `rpm` (Float) — Nominal rotational shaft speed

### 3. `checkpoint` (Measurement Sessions)
- `id` (PK, Integer)
- `master_id` (FK $\to$ `master_table.id`)
- `start`, `end`, `duration`
- `is_base` (Boolean) — Marked as baseline calibration signature

### 4. `trend_metric` (Tier 1: 1 Hz Time-Series Hypertable)
- `id` (PK, Integer)
- `checkpoint_id` (FK $\to$ `checkpoint.id`, Indexed)
- `timestamp` (DateTime, Indexed)
- `axis` (String: `X`, `Y`, `Z`)
- `accel_rms`, `accel_peak`, `accel_p2p`, `crest_factor`, `kurtosis` ($g$)
- `velocity_rms` ($\text{mm/s}$)
- `iso_zone` (`A`, `B`, `C`, `D`)

### 5. `waveform_chunk` (Tier 2: Compressed Binary Raw Waveform Blobs)
- `id` (PK, Integer)
- `checkpoint_id` (FK $\to$ `checkpoint.id`, Indexed)
- `axis` (String: `X`, `Y`, `Z`)
- `start_time` (DateTime)
- `sample_rate` (Float, default $26666.67\text{ Hz}$)
- `sample_count` (Integer)
- `sensitivity` (Float, default $0.000122\text{ g/LSB}$)
- `compression` (String, default `zlib`)
- `raw_bytes` (LargeBinary / BYTEA)

---

## 🖥️ Frontend Modules & UI Specifications

### Module 1: Machine & Sensor Configuration Studio
- **Machine Catalog**: Add, edit, or remove machines with work center/line assignment and technical metadata.
- **Sensor & Checkpoint Mapping**: Bind sensor hardware nodes (`device_id`) to specific machine measurement points.
- **Bearing Kinematic Calculator**: Input $N$, $d$, $D$, $\theta$, and RPM with real-time computation of BPFO, BPFI, BSF, and FTF defect orders.
- **Isometric Layout Coordinator**: Visual positioning of machines on the isometric grid ($U, V$ coordinates, line rows, spacing).

### Module 2: 3D Isometric Live Fleet Monitoring
- **Visual Design**: Replicates the isometric shopfloor engine in `ManagerialOverview.vue` with Barlow Condensed and Manrope fonts.
- **Platform Bases**: Isometric 3D bases with glowing alert halos based on status (`OK` = Green, `WARNING` = Amber, `CRITICAL` = Red, `DISCONNECTED` = Slate Gray).
- **Navigation**: Smooth panning, zooming (mouse wheel & HUD buttons), and automatic view-fitting.
- **Telemetry HUD**: Displays current machine health, latest timestamp, ISO severity status, velocity RMS ($\text{mm/s}$), peak acceleration ($g$), and crest factor.
- **Alert Feed**: Left-hand sidebar categorizing lines, critical/warning badges, and parameter anomalies.

### Module 3: Scientific Vibration Analysis & FFT Workstation
- **Checkpoint Selector**: Choose machine, measurement point, axis ($X/Y/Z$), and measurement session.
- **Time-Domain Waveform**:
  - High-resolution plot of up to 133,000+ samples ($5\text{s}$ at $26.6\text{ kHz}$).
  - Zoom & Pan along time axis ($0$ to $5000\text{ ms}$).
  - Stat box: $g\text{ RMS}$, $g\text{ Peak}$, $g\text{ Pk-Pk}$, Crest Factor, Kurtosis.
- **FFT Spectrum Analyzer**:
  - Selectable Windowing: Hanning, Hamming, Blackman-Harris, Flattop, Rectangular.
  - Engineering Units: Acceleration ($g$), Velocity ($\text{mm/s}$ RMS), Displacement ($\mu\text{m}$).
  - Scaling: Linear, Logarithmic, Decibel ($\text{dB}$).
  - Harmonics Cursor ($1X, 2X, \dots, 10X$ with running RPM speed).
  - Sideband Delta Cursor ($\Delta f$ spacing).
  - Bearing Defect Overlays: Colored vertical markers for BPFO, BPFI, BSF, and FTF.
  - ISO 10816 Severity Bands over $10 - 1000\text{ Hz}$.
  - Peak Detection Table listing the top 10 dominant frequencies.

---

## 🔌 Backend API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/overview` | Aggregated isometric factory layout, live machine states & alert counts |
| `GET` | `/machine/` | List all configured machines |
| `POST`| `/machine/` | Register a new machine |
| `PUT` | `/machine/{id}` | Update machine details & work center |
| `GET` | `/master-table/` | List all sensor-to-machine checkpoint mappings |
| `POST`| `/master-table/` | Create sensor mapping with bearing geometry ($N, d, D, \theta, \text{RPM}$) |
| `GET` | `/checkpoint/` | List measurement checkpoint sessions |
| `GET` | `/trends/checkpoint/{id}` | Retrieve 1 Hz statistical metrics ($g\text{ RMS}, \text{mm/s RMS}, \text{Kurtosis}$) |
| `GET` | `/waveforms/checkpoint/{id}/latest/samples` | Get decompressed float32 raw waveform samples |
| `POST`| `/analysis/fft` | Compute server-side FFT with windowing, spectral integration, and defect overlays |
| `GET` | `/defects/machine/{id}` | Calculate kinematic defect frequencies for all machine bearings |
| `GET` | `/devices` | List active fleet nodes and scheduler state |
| `POST`| `/devices/scheduler/trigger` | Trigger immediate burst measurement across all nodes |
| `WS`  | `/ws/live/{device_id}` | Live high-speed WebSocket vibration stream |

---

## 🚀 Installation & Quick Start

### 1. Backend Setup
```bash
cd backend
python -m venv venv
# On Windows:
.\venv\Scripts\activate
# On Linux:
source venv/bin/activate

pip install -r requirements.txt

# Seed realistic demo data into PostgreSQL:
python -m app.seed_db

# Start FastAPI server:
python run.py
```
*Swagger API Docs:* `http://localhost:8000/docs`

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
*Frontend URL:* `http://localhost:5173`
