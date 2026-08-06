# safe-location-sharing

This repository contains a small consent-first demo for sharing a user's location and optional device information. It includes a client-side HTML app that prompts the user for permission and sends the allowed fields to a configurable server endpoint, and a simple example server (Express) that receives and stores received location payloads.

Security & privacy
- The client asks the user for permission before collecting any location or device data.
- Only the data the user explicitly agrees to share is collected and sent.
- Do not deploy this server publicly without adding authentication, HTTPS, rate limiting, and a proper data-retention policy.

Structure
- client/: static HTML + JavaScript client. Open client/index.html in a browser or host it on any static file server.
- server/: example Node/Express receiver and a Dockerfile to build an image.

See usage below.
