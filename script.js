const game = document.getElementById("game");
const scoreBoard = document.getElementById("scoreBoard");
const speedBoard = document.getElementById("speedBoard");
const generationBoard = document.getElementById("generationBoard");
const message = document.getElementById("message");
const modeSelect = document.getElementById("modeSelect");
const simSpeedRange = document.getElementById("simSpeedRange");
const simSpeedValue = document.getElementById("simSpeedValue");
const pauseBtn = document.getElementById("pauseBtn");
const resetBtn = document.getElementById("resetBtn");
const colorToggle = document.getElementById("colorToggle");

const GROUND_HEIGHT = 36;
const DINO_X = 70;
const POPULATION_SIZE = 100;
const SURVIVOR_COUNT = 20;
const MUTATION_RATE = 0.06;
const MUTATION_STRENGTH = 0.28;
const GRAVITY = 0.82;
const JUMP_STRENGTH = 13.5;
const BASE_SPEED = 4.2;
const MAX_SPEED = 13.5;
const INPUT_SIZE = 6;
const OUTPUT_SIZE = 3; // [correr, pular, abaixar]

let generation = 1;
let score = 0;
let speed = BASE_SPEED;
let spawnTimer = 0;
let obstacleId = 0;
let paused = false;
let bestEverFitness = 0;
let mode = "ai";
let manualDead = false;
let manualStarted = false;
let manualHiScore = Number.parseInt(localStorage.getItem("dino_manual_hi") || "0", 10);

let dinos = [];
let obstacles = [];
let clouds = [];
let manualDino = null;
const keys = { up: false, down: false };
let cloudSpawnTimer = 0;
let frameTimer = 0;
let simulationSpeed = 1;

function formatScore(value) {
  return String(Math.max(0, Math.floor(value))).padStart(5, "0");
}

function randomValue(scale = 1) {
  return (Math.random() * 2 - 1) * scale;
}

function createRandomBrain() {
  const weights = [];
  for (let o = 0; o < OUTPUT_SIZE; o += 1) {
    const row = [];
    for (let i = 0; i < INPUT_SIZE; i += 1) {
      row.push(randomValue(1));
    }
    weights.push(row);
  }
  return {
    weights,
    biases: Array.from({ length: OUTPUT_SIZE }, () => randomValue(0.5))
  };
}

function cloneBrain(brain) {
  return {
    weights: brain.weights.map((row) => row.slice()),
    biases: brain.biases.slice()
  };
}

function createDino(brain) {
  const element = document.createElement("div");
  element.className = "ai-dino";
  element.style.left = `${DINO_X}px`;
  element.style.bottom = `${GROUND_HEIGHT}px`;
  game.appendChild(element);

  return {
    brain: cloneBrain(brain),
    element,
    alive: true,
    y: GROUND_HEIGHT,
    vy: 0,
    jumping: false,
    ducking: false,
    fitness: 0
  };
}

function updateDinoSprite(dino, useFrameA) {
  dino.element.classList.remove("frame-a", "frame-b");
  if (dino.ducking) return;
  dino.element.classList.add(useFrameA ? "frame-a" : "frame-b");
}

function createManualDino() {
  const dino = createDino(createRandomBrain());
  dino.element.classList.add("player-dino", "best");
  return dino;
}

function clearObstacles() {
  for (const obstacle of obstacles) {
    obstacle.element.remove();
  }
  obstacles = [];
}

function clearClouds() {
  for (const cloud of clouds) {
    cloud.element.remove();
  }
  clouds = [];
}

function createObstacle() {
  const element = document.createElement("div");
  element.className = "obstacle";

  const isBird = Math.random() < 0.3;
  let bottom = GROUND_HEIGHT;
  let width = 22;
  let height = 44;

  if (isBird) {
    element.classList.add("bird");
    width = 38;
    height = 22;
    bottom = Math.random() < 0.5 ? GROUND_HEIGHT + 16 : GROUND_HEIGHT + 58;
  } else {
    element.classList.add("cactus");
    if (Math.random() < 0.4) {
      element.classList.add("small");
      width = 18;
      height = 34;
    }
  }

  const obstacle = {
    id: obstacleId++,
    x: game.clientWidth + 10,
    width,
    height,
    bottom,
    isBird,
    element
  };

  element.style.left = `${obstacle.x}px`;
  element.style.bottom = `${obstacle.bottom}px`;
  game.appendChild(element);
  obstacles.push(obstacle);
}

function createCloud() {
  const element = document.createElement("div");
  element.className = "cloud";
  const cloud = {
    x: game.clientWidth + 20,
    y: 35 + Math.random() * 85,
    speed: 0.6 + Math.random() * 0.8,
    element
  };
  element.style.left = `${cloud.x}px`;
  element.style.top = `${cloud.y}px`;
  game.appendChild(element);
  clouds.push(cloud);
}

function getNextObstacle() {
  let candidate = null;
  let minDist = Infinity;

  for (const obstacle of obstacles) {
    const dist = obstacle.x + obstacle.width - DINO_X;
    if (dist >= -5 && dist < minDist) {
      minDist = dist;
      candidate = obstacle;
    }
  }

  return candidate;
}

function brainDecision(brain, inputs) {
  const scores = [0, 0, 0];
  for (let o = 0; o < OUTPUT_SIZE; o += 1) {
    let sum = brain.biases[o];
    for (let i = 0; i < INPUT_SIZE; i += 1) {
      sum += brain.weights[o][i] * inputs[i];
    }
    scores[o] = sum;
  }

  let bestIndex = 0;
  for (let i = 1; i < scores.length; i += 1) {
    if (scores[i] > scores[bestIndex]) {
      bestIndex = i;
    }
  }
  return bestIndex;
}

function setDucking(dino, active) {
  if (dino.jumping) {
    dino.ducking = false;
    dino.element.classList.remove("ducking");
    return;
  }
  dino.ducking = active;
  dino.element.classList.toggle("ducking", active);
}

function jump(dino) {
  if (!dino.jumping) {
    dino.vy = JUMP_STRENGTH;
    dino.jumping = true;
    setDucking(dino, false);
  }
}

function updateDinoPhysics(dino) {
  if (!dino.jumping) return;

  dino.vy -= GRAVITY;
  dino.y += dino.vy;
  if (dino.y <= GROUND_HEIGHT) {
    dino.y = GROUND_HEIGHT;
    dino.vy = 0;
    dino.jumping = false;
  }
}

function getDinoRect(dino) {
  const width = dino.ducking ? 58 : 46;
  const height = dino.ducking ? 30 : 50;
  return {
    left: DINO_X,
    right: DINO_X + width,
    bottom: dino.y,
    top: dino.y + height
  };
}

function getObstacleRect(obstacle) {
  return {
    left: obstacle.x,
    right: obstacle.x + obstacle.width,
    bottom: obstacle.bottom,
    top: obstacle.bottom + obstacle.height
  };
}

function collide(rectA, rectB) {
  return (
    rectA.left < rectB.right - 5 &&
    rectA.right > rectB.left + 5 &&
    rectA.bottom < rectB.top - 3 &&
    rectA.top > rectB.bottom + 3
  );
}

function updateObstacles(delta) {
  for (const obstacle of obstacles) {
    obstacle.x -= speed * delta;
    obstacle.element.style.left = `${obstacle.x}px`;
    if (obstacle.isBird) {
      const flap = Math.floor(frameTimer / 7) % 2 === 0;
      obstacle.element.classList.toggle("flap", flap);
    }
  }

  obstacles = obstacles.filter((obstacle) => {
    if (obstacle.x < -80) {
      obstacle.element.remove();
      return false;
    }
    return true;
  });
}

function updateClouds(delta) {
  cloudSpawnTimer -= delta;
  if (cloudSpawnTimer <= 0) {
    createCloud();
    cloudSpawnTimer = 65 + Math.random() * 120;
  }

  for (const cloud of clouds) {
    cloud.x -= cloud.speed * delta;
    cloud.element.style.left = `${cloud.x}px`;
  }

  clouds = clouds.filter((cloud) => {
    if (cloud.x < -70) {
      cloud.element.remove();
      return false;
    }
    return true;
  });
}

function senseInputs(dino, obstacle) {
  const widthNorm = game.clientWidth || 900;
  if (!obstacle) {
    return [
      1,
      0,
      0,
      0,
      (speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED),
      (dino.y - GROUND_HEIGHT) / 120
    ];
  }

  const dist = Math.max(0, obstacle.x - DINO_X);
  const obstacleCenter = obstacle.bottom + obstacle.height / 2;
  return [
    Math.min(1, dist / widthNorm),
    Math.min(1, obstacle.width / 60),
    Math.min(1, obstacle.height / 80),
    Math.min(1, obstacleCenter / 180),
    (speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED),
    obstacle.isBird ? 1 : 0
  ];
}

function updatePopulation(delta) {
  const nextObstacle = getNextObstacle();
  let aliveCount = 0;

  for (const dino of dinos) {
    if (!dino.alive) continue;
    aliveCount += 1;

    const inputs = senseInputs(dino, nextObstacle);
    const action = brainDecision(dino.brain, inputs);
    if (action === 1) {
      jump(dino);
    } else if (action === 2) {
      setDucking(dino, true);
    } else {
      setDucking(dino, false);
    }

    updateDinoPhysics(dino);
    dino.fitness += delta * 10 + speed * 0.02;
    const shouldRun = !dino.jumping && !dino.ducking;
    updateDinoSprite(dino, shouldRun ? Math.floor(frameTimer / 6) % 2 === 0 : true);

    const dinoRect = getDinoRect(dino);
    for (const obstacle of obstacles) {
      if (collide(dinoRect, getObstacleRect(obstacle))) {
        dino.alive = false;
        dino.element.classList.remove("frame-a", "frame-b");
        dino.element.classList.add("dead");
        aliveCount -= 1;
        break;
      }
    }

    dino.element.style.bottom = `${dino.y}px`;
  }

  return aliveCount;
}

function updateManualPlayer(delta) {
  if (!manualDino || manualDead) return 0;
  if (!manualStarted) {
    updateDinoSprite(manualDino, true);
    return 1;
  }

  if (keys.up) jump(manualDino);
  setDucking(manualDino, keys.down);
  updateDinoPhysics(manualDino);
  manualDino.fitness += delta * 10 + speed * 0.02;
  const shouldRun = !manualDino.jumping && !manualDino.ducking;
  updateDinoSprite(manualDino, shouldRun ? Math.floor(frameTimer / 6) % 2 === 0 : true);
  manualDino.element.style.bottom = `${manualDino.y}px`;

  const dinoRect = getDinoRect(manualDino);
  for (const obstacle of obstacles) {
    if (collide(dinoRect, getObstacleRect(obstacle))) {
      manualDead = true;
      manualDino.alive = false;
      manualDino.element.classList.remove("frame-a", "frame-b");
      if (score > manualHiScore) {
        manualHiScore = Math.floor(score);
        localStorage.setItem("dino_manual_hi", String(manualHiScore));
      }
      message.textContent = "Voce perdeu! Pressione R para reiniciar no modo manual.";
      return 0;
    }
  }
  return 1;
}

function selectParent(parents) {
  const totalRank = (parents.length * (parents.length + 1)) / 2;
  let pick = Math.random() * totalRank;

  for (let i = 0; i < parents.length; i += 1) {
    const rankWeight = parents.length - i;
    pick -= rankWeight;
    if (pick <= 0) return parents[i];
  }

  return parents[0];
}

function crossover(parentA, parentB) {
  const child = createRandomBrain();
  for (let o = 0; o < OUTPUT_SIZE; o += 1) {
    child.biases[o] = Math.random() < 0.5 ? parentA.biases[o] : parentB.biases[o];
    for (let i = 0; i < INPUT_SIZE; i += 1) {
      child.weights[o][i] = Math.random() < 0.5
        ? parentA.weights[o][i]
        : parentB.weights[o][i];
    }
  }
  return child;
}

function mutate(brain) {
  for (let o = 0; o < OUTPUT_SIZE; o += 1) {
    if (Math.random() < MUTATION_RATE) {
      brain.biases[o] += randomValue(MUTATION_STRENGTH);
    }
    for (let i = 0; i < INPUT_SIZE; i += 1) {
      if (Math.random() < MUTATION_RATE) {
        brain.weights[o][i] += randomValue(MUTATION_STRENGTH);
      }
    }
  }
}

function buildNextGeneration() {
  const ranked = dinos.slice().sort((a, b) => b.fitness - a.fitness);
  const bestFitness = ranked[0].fitness;
  bestEverFitness = Math.max(bestEverFitness, bestFitness);
  const parents = ranked.slice(0, SURVIVOR_COUNT).map((d) => d.brain);

  for (const dino of dinos) {
    dino.element.remove();
  }

  const nextBrains = [];
  nextBrains.push(cloneBrain(parents[0]));
  nextBrains.push(cloneBrain(parents[1]));

  while (nextBrains.length < POPULATION_SIZE) {
    const parentA = selectParent(parents);
    const parentB = selectParent(parents);
    const child = crossover(parentA, parentB);
    mutate(child);
    nextBrains.push(child);
  }

  dinos = nextBrains.map((brain) => createDino(brain));
  dinos[0].element.classList.add("best");
  clearObstacles();

  generation += 1;
  score = 0;
  speed = BASE_SPEED;
  spawnTimer = 20;
  message.textContent = `Geracao ${generation} | melhor atual: ${Math.floor(bestFitness)} | melhor geral: ${Math.floor(bestEverFitness)}`;
}

function setupInitialPopulation() {
  const brains = Array.from({ length: POPULATION_SIZE }, () => createRandomBrain());
  dinos = brains.map((brain) => createDino(brain));
  dinos[0].element.classList.add("best");
  spawnTimer = 20;
}

function startManualMode() {
  for (const dino of dinos) {
    dino.element.remove();
  }
  dinos = [];
  clearObstacles();
  clearClouds();
  score = 0;
  speed = BASE_SPEED;
  spawnTimer = 30;
  cloudSpawnTimer = 20;
  manualDead = false;
  manualStarted = false;
  manualDino = createManualDino();
  updateDinoSprite(manualDino, true);
  generationBoard.textContent = "Modo: Manual | Vivos: 1";
  message.textContent = "Modo manual pronto. Pressione Espaco ou Seta Cima para iniciar.";
  modeSelect.value = "manual";
}

function restartManualRun() {
  if (!manualDino) return;
  clearObstacles();
  clearClouds();
  score = 0;
  speed = BASE_SPEED;
  spawnTimer = 30;
  cloudSpawnTimer = 20;
  manualDead = false;
  manualStarted = false;
  manualDino.y = GROUND_HEIGHT;
  manualDino.vy = 0;
  manualDino.jumping = false;
  manualDino.ducking = false;
  manualDino.alive = true;
  manualDino.element.style.bottom = `${GROUND_HEIGHT}px`;
  manualDino.element.classList.remove("ducking");
  updateDinoSprite(manualDino, true);
  message.textContent = "Modo manual pronto. Pressione Espaco ou Seta Cima para iniciar.";
}

function startAiMode() {
  if (manualDino) {
    manualDino.element.remove();
    manualDino = null;
  }
  clearObstacles();
  clearClouds();
  generation = 1;
  bestEverFitness = 0;
  score = 0;
  speed = BASE_SPEED;
  cloudSpawnTimer = 20;
  setupInitialPopulation();
  message.textContent = "Treinando rede genetica...";
  modeSelect.value = "ai";
}

function updateHud(aliveCount) {
  scoreBoard.textContent = mode === "manual"
    ? `HI ${formatScore(manualHiScore)}  ${formatScore(score)}`
    : `GEN ${String(generation).padStart(3, "0")}  ${formatScore(score)}`;
  speedBoard.textContent = `Velocidade: ${(speed / BASE_SPEED).toFixed(2)}x`;
  generationBoard.textContent = mode === "ai"
    ? `Geracao: ${generation} | Vivos: ${aliveCount}`
    : `Modo: Manual | Vivos: ${aliveCount}`;
}

function tick(delta) {
  frameTimer += delta;
  const canAdvance = mode === "ai" || manualStarted;
  if (canAdvance) {
    score += delta * 10;
    speed = Math.min(MAX_SPEED, BASE_SPEED + score * 0.0105);

    spawnTimer -= delta;
    if (spawnTimer <= 0) {
      createObstacle();
      const minGap = Math.max(35, 110 - speed * 3);
      const maxGap = Math.max(70, 180 - speed * 4);
      spawnTimer = minGap + Math.random() * (maxGap - minGap);
    }

    updateObstacles(delta);
  }
  updateClouds(delta);

  const aliveCount = mode === "ai"
    ? updatePopulation(delta)
    : updateManualPlayer(delta);
  updateHud(aliveCount);

  if (mode === "ai" && aliveCount <= 0) {
    buildNextGeneration();
  }
}

function togglePause(forceValue) {
  paused = typeof forceValue === "boolean" ? forceValue : !paused;
  pauseBtn.textContent = paused ? "Continuar" : "Pausar";
  if (paused) {
    message.textContent = "Simulacao pausada.";
  } else if (mode === "ai") {
    message.textContent = `Geracao ${generation} em execucao`;
  } else if (!manualStarted) {
    message.textContent = "Modo manual pronto. Pressione Espaco ou Seta Cima para iniciar.";
  } else {
    message.textContent = "Modo manual em execucao.";
  }
}

function resetCurrentMode() {
  if (mode === "ai") {
    startAiMode();
  } else {
    if (!manualDino) {
      startManualMode();
    } else {
      restartManualRun();
    }
  }
  togglePause(false);
}

let lastTime = performance.now();

function loop(now) {
  const deltaRaw = (now - lastTime) / 16.67;
  const delta = Math.min(deltaRaw * simulationSpeed, 1.8 * simulationSpeed);
  lastTime = now;

  if (!paused) {
    tick(delta);
  }

  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  if (event.code === "KeyM") {
    event.preventDefault();
    mode = mode === "ai" ? "manual" : "ai";
    if (mode === "manual") {
      startManualMode();
    } else {
      startAiMode();
    }
    return;
  }

  if (event.code === "ArrowDown") {
    keys.down = true;
  }

  if (event.code === "ArrowUp") {
    keys.up = true;
    if (mode === "manual" && !manualDead) {
      manualStarted = true;
      message.textContent = "Modo manual em execucao.";
    }
  }

  if (event.code === "KeyR" && mode === "manual") {
    event.preventDefault();
    restartManualRun();
    return;
  }

  if (event.code === "Space") {
    event.preventDefault();
    if (mode === "manual") {
      keys.up = true;
      if (!manualDead) {
        manualStarted = true;
        message.textContent = "Modo manual em execucao.";
      }
      return;
    }
    togglePause();
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code === "ArrowDown") {
    keys.down = false;
  }
  if (event.code === "ArrowUp" || event.code === "Space") {
    keys.up = false;
  }
});

modeSelect.addEventListener("change", () => {
  mode = modeSelect.value;
  if (mode === "manual") {
    startManualMode();
  } else {
    startAiMode();
  }
  togglePause(false);
});

simSpeedRange.addEventListener("input", () => {
  simulationSpeed = Number.parseFloat(simSpeedRange.value);
  simSpeedValue.textContent = `${simulationSpeed.toFixed(1)}x`;
});

pauseBtn.addEventListener("click", () => {
  togglePause();
});

resetBtn.addEventListener("click", () => {
  resetCurrentMode();
});

colorToggle.addEventListener("change", () => {
  game.classList.toggle("colorful", colorToggle.checked);
});

setupInitialPopulation();
game.classList.toggle("colorful", colorToggle.checked);
simSpeedValue.textContent = `${simulationSpeed.toFixed(1)}x`;
message.classList.remove("hidden");
message.textContent = "Treinando rede genetica...";
requestAnimationFrame(loop);
