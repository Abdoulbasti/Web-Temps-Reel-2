# Web-Temps-Reel-2

## Lancement

```sh
docker compose up --build -d
```

- Participants : http://localhost:3000
- Animateur : http://localhost:3000/animateur

Token de test de l'animateur : `animateur-test`

## Événements socket.io

| Nom | Sens | Données |
| --- | --- | --- |
| `connection` | client → serveur | `auth: { pseudo: string, previousId?: string }` (`previousId` : ancien `socket.id` après une coupure) |
| `connection` sur `/animateur` | client → serveur | `auth: { token: string }` |
| `connect_error` | serveur → client | `{ message: string }` (raison du refus) |
| `room:list` | serveur → client | `string[]` (salles du salon) |
| `room:join` | client → serveur | `string` (salle à rejoindre) |
| `room:joined` | serveur → client | `string` (salle rejointe) |
| `room:members` | serveur → client | `string[]` (pseudos présents dans la salle) |
| `poll:open` sur `/animateur` | client → serveur | `{ room: string, question: string, choices: string[] }`, réponse : `{ ok: boolean, error?: string }` |
| `poll:close` sur `/animateur` | client → serveur | `string` (salle), réponse : `{ ok: boolean, error?: string }` |
| `poll:opened` | serveur → client | `{ pollId: number, room: string, question: string, results: { choice: string, votes: number }[] }`, puis `string` (choix déjà voté, facultatif) |
| `poll:closed` | serveur → client | `{ pollId: number, room: string, question: string, results: { choice: string, votes: number }[] }` |
| `poll:vote` | client → serveur | `{ pollId: number, choice: string }`, réponse : `{ ok: boolean, error?: string }` |
| `poll:results` (aussi sur `/animateur`) | serveur → client | `{ pollId: number, room: string, question: string, results: { choice: string, votes: number }[] }` |

https://github.com/Abdoulbasti/Web-Temps-Reel-2