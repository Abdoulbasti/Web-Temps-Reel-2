import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import type { Participant, Poll } from "./types";

type PollRequest = Pick<Poll, "room" | "question" | "choices">;
type PollResponse = { ok: boolean; error?: string };

type ClientEvents = {
  "room:join": (room: string) => void;
  "poll:open": (request: unknown, reply: (response: PollResponse) => void) => void;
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
const polls: Poll[] = [];

function sendMembers(room: string) {
  const pseudos = [...participants.values()]
    .filter((participant) => participant.room === room)
    .map((participant) => participant.pseudo);

  io.to(room).emit("room:members", pseudos);
}

function isPollRequest(value: unknown): value is PollRequest {
  if (typeof value !== "object" || value === null) return false;

  const { room, question, choices } = value as Record<string, unknown>;
  return (
    typeof room === "string" &&
    typeof question === "string" &&
    Array.isArray(choices) &&
    choices.every((choice: unknown) => typeof choice === "string")
  );
}

function openPoll(request: unknown): PollResponse {
  if (!isPollRequest(request)) return { ok: false, error: "Sondage invalide" };

  const { room } = request;
  const question = request.question.trim();
  const choices = request.choices.map((choice) => choice.trim());

  if (!ROOMS.includes(room)) {
    return { ok: false, error: "Cette salle n'existe pas" };
  }
  if (question === "") {
    return { ok: false, error: "La question est obligatoire" };
  }
  if (choices.length < 2 || choices.length > 4) {
    return { ok: false, error: "Il faut entre 2 et 4 choix" };
  }
  if (choices.includes("")) {
    return { ok: false, error: "Un choix ne peut pas être vide" };
  }
  if (new Set(choices).size !== choices.length) {
    return { ok: false, error: "Les choix doivent être différents" };
  }
  if (polls.some((poll) => poll.room === room && poll.open)) {
    return { ok: false, error: "Un sondage est déjà ouvert dans cette salle" };
  }

  polls.push({ id: polls.length + 1, room, question, choices, open: true });
  return { ok: true };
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

const animateurs = io.of("/animateur");

animateurs.use((socket, next) => {
  const token: unknown = socket.handshake.auth.token;

  if (!ANIMATEUR_TOKEN || token !== ANIMATEUR_TOKEN) {
    next(new Error("Token invalide"));
    return;
  }

  next();
});

animateurs.on("connection", (socket) => {
  socket.emit("room:list", ROOMS);

  socket.on("poll:open", (request, reply) => {
    if (typeof reply === "function") reply(openPoll(request));
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
