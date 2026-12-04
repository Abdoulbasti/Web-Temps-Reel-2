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
| `connection` | client → serveur | `auth: { pseudo: string }` |
| `connect_error` | serveur → client | `{ message: string }` (raison du refus) |
