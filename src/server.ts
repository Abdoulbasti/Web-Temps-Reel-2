import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import type { Participant } from "./types";

type ClientEvents = {
  "room:join": (room: string) => void;
};

type ServerEvents = {
  "room:list": (rooms: string[]) => void;
  "room:joined": (room: string) => void;
  "room:members": (pseudos: string[]) => void;
};

const PORT = 3000;
const ANIMATEUR_TOKEN = process.env.ANIMATEUR_TOKEN;
const ROOMS = ["Salle A", "Salle B", "Salle C"];

const app = express();
const httpServer = createServer(app);
const io = new Server<ClientEvents, ServerEvents, {}, Participant>(httpServer, {
  transports: ["websocket"],
});

const participants = new Map<string, Participant>();

function sendMembers(room: string) {
  const pseudos = [...participants.values()]
    .filter((participant) => participant.room === room)
    .map((participant) => participant.pseudo);

  io.to(room).emit("room:members", pseudos);
}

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
  socket.emit("room:list", ROOMS);

  socket.on("room:join", (room) => {
    const previous = socket.data.room;
    if (!ROOMS.includes(room) || room === previous) return;

    if (previous) socket.leave(previous);
    socket.join(room);
    socket.data.room = room;
    socket.emit("room:joined", room);

    if (previous) sendMembers(previous);
    sendMembers(room);
  });

  socket.on("disconnect", () => {
    participants.delete(pseudo);
    if (socket.data.room) sendMembers(socket.data.room);
  });
});

io.of("/animateur").use((socket, next) => {
  const token: unknown = socket.handshake.auth.token;

  if (!ANIMATEUR_TOKEN || token !== ANIMATEUR_TOKEN) {
    next(new Error("Token invalide"));
    return;
  }

  next();
});

httpServer.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
