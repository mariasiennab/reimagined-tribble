const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(__dirname));

const GAME_PIN = "8492";

// Shared game state
let roomState = {
  pin: GAME_PIN,
  gameStarted: false,
  currentRound: 0,
  players: {} // socketId -> { name, status, time, isCorrect }
};

const statements = [
  { text: "Bananas are berries, but strawberries are not.", isLie: false },
  { text: "Humans share 50% of their DNA with bananas.", isLie: false },
  { text: "Goldfish have a memory span of only 3 seconds.", isLie: true }
];

io.on('connection', (socket) => {
  // Send current state to newly connected client
  socket.emit('stateUpdate', roomState);

  // Player joins room
  socket.on('joinRoom', ({ name, pin }) => {
    if (pin !== GAME_PIN) {
      socket.emit('errorMsg', 'Invalid Game PIN!');
      return;
    }
    
    roomState.players[socket.id] = {
      name: name,
      status: roomState.gameStarted ? 'spectating' : 'ready',
      time: null,
      isCorrect: null
    };

    socket.emit('joinedSuccess', { name, pin });
    io.emit('stateUpdate', roomState);
  });

  // Host starts round for everyone
  socket.on('startRound', () => {
    roomState.gameStarted = true;
    roomState.startTime = Date.now();
    
    // Reset player round answers
    Object.keys(roomState.players).forEach(id => {
      roomState.players[id].status = 'answering';
      roomState.players[id].time = null;
      roomState.players[id].isCorrect = null;
    });

    io.emit('roundStarted', { statements });
    io.emit('stateUpdate', roomState);
  });

  // Player submits an answer
  socket.on('submitAnswer', (selectedIndex) => {
    const player = roomState.players[socket.id];
    if (player && player.status === 'answering') {
      const timeTaken = ((Date.now() - roomState.startTime) / 1000).toFixed(2);
      const isLie = statements[selectedIndex].isLie;

      player.status = 'answered';
      player.time = timeTaken;
      player.isCorrect = isLie;

      socket.emit('answerFeedback', { isCorrect: isLie, time: timeTaken });
      io.emit('stateUpdate', roomState);
    }
  });

  // Host resets or kicks player
  socket.on('removePlayer', (socketId) => {
    delete roomState.players[socketId];
    io.emit('stateUpdate', roomState);
  });

  socket.on('resetSession', () => {
    roomState.gameStarted = false;
    roomState.players = {};
    io.emit('sessionReset');
    io.emit('stateUpdate', roomState);
  });

  socket.on('disconnect', () => {
    delete roomState.players[socket.id];
    io.emit('stateUpdate', roomState);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});