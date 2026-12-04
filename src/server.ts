import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";

const PORT = 3000;

const app = express();
const httpServer = createServer(app);

// WebSocket uniquement : pas de long polling.
const io = new Server(httpServer, { transports: ["websocket"] });

httpServer.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
