# ARTHIQ Development Machine

Captured from the user's DxDiag attachment on 2026-12-05. This is local development context, not a production server specification.

- Windows 11 Pro, 64-bit
- AMD Ryzen 5 7500F, 6 cores / 12 logical processors
- 16 GB RAM
- NVIDIA GeForce RTX 5060, about 8 GB dedicated VRAM
- 2560 × 1440 display at 200 Hz

Use available CPU parallelism for builds and tests, with Gradle concurrency and memory settings kept within the 16 GB system budget. Prefer the connected device's `arm64-v8a` target when building Android test APKs. The GPU is available for future local AI/ML training and inference; ordinary Android/web development does not need to keep it busy. Do not run idle load to reach a utilization percentage; use hardware where it shortens real work or enables a measured model workload.
