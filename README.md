# Vacuum System Designer

**Master's Thesis Project**
Slovak University of Technology in Bratislava
Faculty of Electrical Engineering and Information Technology

---

## About

**Vacuum System Designer** is a desktop application for designing and simulating vacuum systems. Users build systems on an interactive grid by placing components — pumps, valves, and chambers — connecting them together, and observing simulated vacuum states in real time.

The application detects hazardous configurations and warns the user before damage can occur, making it a useful tool for both education and practical system planning.

---

## Features

- Grid-based system layout with drag-and-drop components
- Real-time vacuum simulation across three pressure states: air, fore-vacuum, and high-vacuum
- Components: fore-vacuum pump, HV pump, valve, venting valve, chamber
- Safety warnings for dangerous configurations (pump damage, conflicting pumps, large pressure differences)
- Save and load system layouts as JSON files

---

## Installation (Windows)

Download the latest release from the [Releases](../../releases) page.

| File | Description |
|------|-------------|
| `.msi` | Windows Installer — recommended for most users |
| `.exe` | NSIS setup executable — alternative installer |

Run the installer and follow the wizard. No additional dependencies required.

> ⚠️ Windows may show a SmartScreen warning since the app is not code-signed. Click **"More info" → "Run anyway"** to proceed.

---

## Development Setup

Before getting started, follow the [Tauri v2 prerequisites guide](https://v2.tauri.app/start/prerequisites/) which covers installing Node.js, Rust, and the required Microsoft C++ Build Tools.

```bash
npm install
npm run tauri dev
```

To build a release:

```bash
npm run tauri build
```

---

## Built With

- [Tauri](https://tauri.app/) — desktop app framework
- [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) — frontend
- [Tailwind CSS](https://tailwindcss.com/) — styling


## User Manual

A user manual for the application is available detailing installation, component reference, simulation mode, and the safety warning system.

[View User Manual](https://github.com/HorvathMatyas2001/dpPaper/blob/master/UserManual/UserManual.md)
