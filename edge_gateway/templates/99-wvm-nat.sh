#!/bin/bash
# NetworkManager Dispatcher Hook for WVM Edge Gateway
# Ensures 192.168.137.1:1883 legacy MQTT redirection rule is persistent across Wi-Fi AP restarts.

IFACE="$1"
ACTION="$2"

if [ "$ACTION" = "up" ]; then
    /usr/sbin/iptables -t nat -C PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883 2>/dev/null || \
    /usr/sbin/iptables -t nat -A PREROUTING -d 192.168.137.1 -p tcp --dport 1883 -j REDIRECT --to-ports 1883
fi
