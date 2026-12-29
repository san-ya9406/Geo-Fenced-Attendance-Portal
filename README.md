# CampusFlow – Frontend (React + Vite)

Alag VS Code window mein is folder ko kholo.

1. `npm install`   (sirf pehli baar)
2. `npm run dev`
3. Browser: http://localhost:5173  (GPS/camera ke liye hamesha localhost se kholo)

## Backend se connection
- Backend alag folder hai (`backend`, `node server.js`). `.env` mein `VITE_API_URL=http://localhost:4000`.
- Backend chal raha ho to login server par hota hai aur sab device ka data shared rehta hai.
- Local par backend band ho to app purane tareeke se chalta hai (data sirf is browser ke IndexedDB mein).
- Internet par deploy karte waqt backend zaroori hai: `../DEPLOY.md` dekho. Sirf frontend chalana ho: `VITE_USE_BACKEND=false`.

## Demo login
- Student: sanya@campusflow.edu / Student@2026
- Professor: professor@campusflow.edu / Prof@2026
- Admin: admin@campusflow.edu / Admin@2026
