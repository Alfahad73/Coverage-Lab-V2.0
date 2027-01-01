# Raspberry Pi

[All guides](README.md) · [العربية](raspberry-pi-AR.md)

## Before you start

- A Pi 3, 4, 5 or Zero 2 W. 1 GB of memory is enough for one or two stations; the maps are drawn by the device you view them on, not by the Pi.
- **Raspberry Pi OS 64-bit** (Lite is fine). Check with `getconf LONG_BIT`: it must print `64`. Older models, and any 32-bit system, can't run it.
- Node.js isn't needed beforehand: the installer can fetch it.

The Pi that already runs your receiver can also run the recorder. An SSD is kinder to long recordings than an SD card.

## Install

Use the ready-made `linux-arm64` package. Building from source on a Pi is slow and can run out of memory on small models.

```sh
tar xzf wingbits-coverage-lab-*-linux-arm64.tar.gz
cd wingbits-coverage-lab-*-linux-arm64
sh install.sh --service
```

If the receiver software is on this same Pi, add the station with the address `127.0.0.1`.

## Open it from your computer

A Pi usually has no screen. The simplest way is a tunnel from your PC, in PowerShell or a terminal:

```sh
ssh -L 8505:127.0.0.1:8505 pi@raspberrypi.local
```

Leave it open and visit http://127.0.0.1:8505/ on the PC.

To open it from any device on your network, install this way instead:

```sh
sh install.sh --service --network --receivers=127.0.0.1
```

Then visit `https://<the Pi's IP>:8505/`. Read the first password with `cat coverage-lab/.secrets/password`, and change it in **Settings**. List every receiver you'll add after `--receivers=`, separated by commas.

Daily commands, updating and removing are the same as on [Linux](linux.md). To use containers on the Pi, see [Docker](docker.md).

## Problems

- **"This system is 32-bit"**: write the 64-bit image to the card with Raspberry Pi Imager.
- **It stops when you sign out**: `sudo loginctl enable-linger $USER`.
- **Slow or restarting**: check the power supply with `vcgencmd get_throttled`. Anything but `throttled=0x0` means the Pi has been short of power or too hot.
