# DSCS EventOps

Attendance and goodies for the events of the Department Society of Cyber Security, VIT Chennai.

```bash
npm install
npm run dev     # http://localhost:3000, with demo data
```

Without a Supabase project, `npm run dev` shows invented records that reset on reload. [docs/FRONTEND_INTEGRATION.md](docs/FRONTEND_INTEGRATION.md) says how to connect one.
Anyone can browse events at `/`. Participants log in at `/portal/login` with what the organisers sent them. Both need that connection.

- [FRONTEND_INTEGRATION.md](FRONTEND_INTEGRATION.md): endpoints, data shapes, environment variables, who owns what
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md): colours, type and components
- [docs/PARTICIPANT_PORTAL_IMPLEMENTATION.md](docs/PARTICIPANT_PORTAL_IMPLEMENTATION.md): the participant portal, and how to set it up
