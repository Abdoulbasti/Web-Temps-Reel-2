import { createServer } from "node:http";
import express from "express";
import { Server } from "socket.io";
import type { Participant, Poll, Vote } from "./types";

type PollRequest = Pick<Poll, "room" | "question" | "choices">;
type VoteRequest = Pick<Vote, "pollId" | "choice">;
type PollResponse = { ok: boolean; error?: string };
type PollResults = {
  pollId: number;
  room: string;
  question: string;
  results: { choice: string; votes: number }[];
};

type ClientEvents = {
  "room:join": (room: string) => void;
  "poll:open": (request: unknown, reply: (response: PollResponse) => void) => void;
  "poll:vote": (request: unknown, reply: (response: PollResponse) => void) => void;
  "poll:close": (room: string, reply: (response: PollResponse) => void) => void;
};

type ServerEvents = {
  "room:list": (rooms: string[]) => void;
  "room:joined": (room: string) => void;
  "room:members": (pseudos: string[]) => void;
  "poll:opened": (results: PollResults, choice?: string) => void;
  "poll:results": (results: PollResults) => void;
  "poll:closed": (results: PollResults) => void;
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
const votes: Vote[] = [];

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

  const poll: Poll = { id: polls.length + 1, room, question, choices, open: true };
  polls.push(poll);
  io.to(room).emit("poll:opened", getResults(poll));
  return { ok: true };
}

function getResults(poll: Poll): PollResults {
  const pollVotes = votes.filter((vote) => vote.pollId === poll.id);

  return {
    pollId: poll.id,
    room: poll.room,
    question: poll.question,
    results: poll.choices.map((choice) => ({
      choice,
      votes: pollVotes.filter((vote) => vote.choice === choice).length,
    })),
  };
}

function closePoll(room: string): PollResponse {
  const poll = polls.find((poll) => poll.room === room && poll.open);
  if (!poll) {
    return { ok: false, error: "Aucun sondage ouvert dans cette salle" };
  }

  poll.open = false;
  io.to(room).emit("poll:closed", getResults(poll));
  return { ok: true };
}

function isVoteRequest(value: unknown): value is VoteRequest {
  if (typeof value !== "object" || value === null) return false;

  const { pollId, choice } = value as Record<string, unknown>;
  return typeof pollId === "number" && typeof choice === "string";
}

function addVote(participant: Participant, request: unknown): PollResponse {
  if (!isVoteRequest(request)) return { ok: false, error: "Vote invalide" };

  const { pollId, choice } = request;
  const { pseudo, room } = participant;
  const poll = polls.find((poll) => poll.id === pollId);

  if (!poll) {
    return { ok: false, error: "Ce sondage n'existe pas" };
  }
  if (poll.room !== room) {
    return { ok: false, error: "Vous n'êtes pas dans la salle de ce sondage" };
  }
  if (!poll.open) {
    return { ok: false, error: "Ce sondage est clos" };
  }
  if (!poll.choices.includes(choice)) {
    return { ok: false, error: "Ce choix n'existe pas" };
  }
  if (votes.some((vote) => vote.pollId === pollId && vote.pseudo === pseudo)) {
    return { ok: false, error: "Vous avez déjà voté" };
  }

  votes.push({ pollId, pseudo, choice });

  const results = getResults(poll);
  io.to(poll.room).emit("poll:results", results);
  animateurs.emit("poll:results", results);
  return { ok: true };
}

io.use((socket, next) => {
  const pseudo: unknown = socket.handshake.auth.pseudo;
  const previousId: unknown = socket.handshake.auth.previousId;

  if (typeof pseudo !== "string" || pseudo.trim() === "") {
    next(new Error("Le pseudo est obligatoire"));
    return;
  }

  if (typeof previousId === "string") {
    const previous = io.sockets.sockets.get(previousId);
    if (previous?.data.pseudo === pseudo.trim()) previous.disconnect(true);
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

    const poll = polls.find((poll) => poll.room === room && poll.open);
    if (poll) {
      const vote = votes.find((vote) => vote.pollId === poll.id && vote.pseudo === pseudo);
      socket.emit("poll:opened", getResults(poll), vote?.choice);
    }

    if (previous) sendMembers(previous);
    sendMembers(room);
  });

  socket.on("poll:vote", (request, reply) => {
    if (typeof reply === "function") reply(addVote(socket.data, request));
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

  socket.on("poll:close", (room, reply) => {
    if (typeof reply === "function") reply(closePoll(room));
  });
});

httpServer.listen(PORT, () => {
  console.log(`Serveur lancé sur le port ${PORT}`);
});
