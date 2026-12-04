import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import type { Participant } from "./types";

const PORT = 3000;

const app = express();
const httpServer = createServer(app);
const io = new Server<{}, {}, {}, Participant>(httpServer, {
  transports: ["websocket"],
});

const participants = new Map<string, Participant>();

io.use((socket, next) => {
  const pseudo: unknown = socket.handshake.auth.pseudo;

  if (typeof pseudo !== "string" || pseudo.trim() === "") {
    next(new Error("Le pseudo est obligatoire"));
    return;
  }

  if (participants.has(pseudo.trim())) {
    next(new Error("Ce pseudo est déjà pris"));
    return;
  }

  socket.data = { pseudo: pseudo.trim(), room: null };
  next();
});

io.on("connection", (socket) => {
  const { pseudo } = socket.data;
  participants.set(pseudo, socket.data);

  socket.on("disconnect", () => {
    participants.delete(pseudo);
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
