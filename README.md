# VSHARE

VSHARE is a full-stack video sharing and streaming web application built with React, Tailwind CSS, Node.js, Express, FFmpeg, and MongoDB.

## Features

- **Adaptive HLS Video Player**: Playback via `hls.js` with playback speed controls (0.5x to 2x), quality selection, and keyboard shortcuts (`Space`/`K` play/pause, `F` fullscreen, `M` mute, Left/Right arrows to seek).
- **Video Upload & Transcoding**: Upload `.mp4`, `.mkv`, `.avi`, `.mov`, or `.webm` videos. Background FFmpeg worker generates `.m3u8` playlists, `.ts` segments, and an automatic thumbnail when none is provided.
- **User Accounts & Channels**: JWT authentication with bcrypt password hashing, creator channel pages, bio editing, and video management (edit/delete).
- **Social Interactions**: Likes, dislikes, nested comment replies, channel subscriptions, and a personal watchlist.

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS, React Router, Axios, hls.js, Lucide Icons
- **Backend**: Node.js, Express, Mongoose, Multer, fluent-ffmpeg, JWT, bcryptjs
- **Database**: MongoDB

## Running Locally

### 1. Backend API (Port 5000)

```bash
cd server
npm install
node seed.js
npm run dev
```

### 2. Frontend Client (Port 5173)

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Demo Accounts

- `bharat@vshare.io` / `password123`
- `siddhi@vshare.io` / `password123`
- `alex@vshare.io` / `password123`
