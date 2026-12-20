(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const exampleProgram = `# Example program
MOV R0, 5
MOV R1, 10
ADD R0, R1
STORE R0, 5
HLT`;
  const REG_NAMES = ["R0", "R1", "R2", "R3"];
  const STAGES = ["fetch", "decode", "execute", "store"];
  const memorySize = 16;

  let cpu, program, currentInstruction, currentStage, halted, loaded, cycleCount;
  let running = false;
  let runTimer = null;

  function freshCPU() {
    return {
      PC: 0, IR: "---", MAR: 0, MDR: 0,
      registers: { R0: 0, R1: 0, R2: 0, R3: 0 },
      memory: Array(memorySize).fill(0),
      zeroFlag: false, aluOperation: "—", aluResult: "—",
      instructionMemory: []
    };
  }

  function parseProgram(source) {
    const lines = source.split(/\r?\n/);
    const instructions = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].split("#")[0].trim();
      if (!line) continue;
      const match = line.match(/^([A-Za-z]+)(?:\s+(.*))?$/);
      if (!match) throw new Error(`Invalid instruction on line ${i + 1}: ${lines[i]}`);
      const opcode = match[1].toUpperCase();
      const args = match[2] ? match[2].split(",").map(x => x.trim().toUpperCase()) : [];
      const counts = { MOV: 2, LOAD: 2, STORE: 2, ADD: 2, SUB: 2, JMP: 1, JZ: 1, HLT: 0 };
      if (!(opcode in counts)) throw new Error(`Unknown instruction "${opcode}" on line ${i + 1}.`);
      if (args.length !== counts[opcode]) throw new Error(`${opcode} requires ${counts[opcode]} operand(s), line ${i + 1}.`);
      instructions.push({ opcode, args, sourceLine: i + 1, text: `${opcode}${args.length ? " " + args.join(", ") : ""}` });
    }
    if (!instructions.length) throw new Error("Please enter at least one instruction.");
    if (instructions.length > memorySize) throw new Error(`The program is too long. Maximum ${memorySize} instructions.`);
    instructions.forEach((ins, index) => validateInstruction(ins, index, instructions.length));
    return instructions;
  }

  function isRegister(value) { return REG_NAMES.includes(value); }
  function parseNumber(value, label) {
    if (!/^-?\d+$/.test(value)) throw new Error(`${label} must be a whole number.`);
    const number = Number(value);
    if (!Number.isSafeInteger(number)) throw new Error(`${label} is outside the supported range.`);
    return number;
  }
  function validateInstruction(ins, index, total) {
    const [a, b] = ins.args;
    if (["MOV", "ADD", "SUB"].includes(ins.opcode)) {
      if (!isRegister(a)) throw new Error(`${ins.opcode}: first operand must be R0, R1, R2 or R3 (line ${ins.sourceLine}).`);
      if (ins.opcode === "MOV") {
        const value = isRegister(b) ? null : parseNumber(b, "MOV value");
        if (value !== null && (value < 0 || value > 255)) throw new Error("MOV values must be between 0 and 255.");
      } else if (!isRegister(b)) throw new Error(`${ins.opcode}: second operand must be a register (line ${ins.sourceLine}).`);
    }
    if (["LOAD", "STORE"].includes(ins.opcode)) {
      if (!isRegister(a)) throw new Error(`${ins.opcode}: first operand must be a register (line ${ins.sourceLine}).`);
      const address = parseNumber(b, "Memory address");
      if (address < 0 || address >= memorySize) throw new Error(`Memory address must be between 0 and ${memorySize - 1}.`);
    }
    if (["JMP", "JZ"].includes(ins.opcode)) {
      const target = parseNumber(a, "Jump target");
      if (target < 0 || target >= total) throw new Error(`Jump target must be between 0 and ${total - 1} (line ${ins.sourceLine}).`);
    }
  }

  function setStatus(message, kind = "normal") {
    $("status").textContent = message;
    $("statusIndicator").style.background = kind === "error" ? "var(--red)" : kind === "success" ? "var(--green)" : "var(--amber)";
  }
  function addLog(message, type = "info") {
    const log = $("log");
    const empty = log.querySelector(".empty-log");
    if (empty) empty.remove();
    const row = document.createElement("div");
    row.className = "log-entry";
    const time = document.createElement("time");
    time.textContent = type.toUpperCase();
    const text = document.createElement("span");
    text.textContent = message;
    row.append(time, text);
    log.prepend(row);
  }
  function updateUI() {
    ["PC", "IR", "MAR", "MDR"].forEach(name => { $(`reg-${name}`).textContent = cpu[name]; });
    REG_NAMES.forEach(name => { $(`reg-${name}`).textContent = cpu.registers[name]; });
    $("aluOperation").textContent = cpu.aluOperation;
    $("aluResult").textContent = cpu.aluResult;
    $("cycleCounter").textContent = `CYCLE ${cycleCount}`;
    $("lineCount").textContent = `${program.length} instruction${program.length === 1 ? "" : "s"}`;
    renderMemory();
  }
  function renderMemory() {
    const grid = $("memoryGrid");
    grid.innerHTML = "";
    for (let i = 0; i < memorySize; i++) {
      const cell = document.createElement("div");
      cell.className = "memory-cell";
      if (loaded && i === cpu.MAR) cell.classList.add("current");
      if (cpu.instructionMemory[i]) cell.classList.add("data");
      const address = document.createElement("div");
      address.className = "address";
      const label = document.createElement("span");
      label.textContent = `ADDR ${i.toString().padStart(2, "0")}`;
      const kind = document.createElement("span");
      kind.textContent = cpu.instructionMemory[i] ? "CODE" : (cpu.memory[i] !== 0 ? "DATA" : "—");
      address.append(label, kind);
      const value = document.createElement("span");
      value.className = "value";
      value.textContent = cpu.instructionMemory[i] ? cpu.instructionMemory[i].text : String(cpu.memory[i]);
      cell.append(address, value);
      grid.append(cell);
    }
  }
  function showStage(stage) {
    STAGES.forEach(name => {
      const element = $(`stage-${name}`);
      element.classList.toggle("active", name === stage);
      element.classList.toggle("done", stage ? STAGES.indexOf(name) < STAGES.indexOf(stage) : false);
    });
    $("progressBar").style.width = stage ? `${(STAGES.indexOf(stage) + 1) * 25}%` : "0%";
  }
  function loadProgram() {
    stopRun();
    try {
      program = parseProgram($("program").value);
      cpu = freshCPU();
      cpu.instructionMemory = [...program];
      currentInstruction = null;
      currentStage = 0;
      halted = false;
      loaded = true;
      cycleCount = 0;
      $("stepBtn").disabled = false;
      $("runBtn").disabled = false;
      $("log").innerHTML = "";
      showStage(null);
      setStatus(`Program loaded successfully: ${program.length} instruction(s) ready.`);
      addLog(`Loaded ${program.length} instruction(s) into memory.`, "LOAD");
      updateUI();
    } catch (error) {
      setStatus(error.message, "error");
      addLog(error.message, "ERROR");
    }
  }
  function fetchStage() {
    if (cpu.PC < 0 || cpu.PC >= program.length) {
      halted = true;
      setStatus("Program counter moved outside the program. Execution stopped.", "error");
      addLog("Execution stopped: PC is outside the loaded program.", "STOP");
      return false;
    }
    cpu.MAR = cpu.PC;
    cpu.MDR = cpu.instructionMemory[cpu.MAR].text;
    cpu.IR = cpu.MDR;
    currentInstruction = cpu.instructionMemory[cpu.PC];
    cpu.PC++;
    setStatus(`FETCH: Retrieved "${currentInstruction.text}" from memory address ${cpu.MAR}.`);
    addLog(`Fetched "${currentInstruction.text}" from address ${cpu.MAR}.`, "FETCH");
    return true;
  }
  function decodeStage() {
    const ins = currentInstruction;
    setStatus(`DECODE: Control Unit identified the ${ins.opcode} instruction.`);
    addLog(`Decoded opcode ${ins.opcode}; operands: ${ins.args.join(", ") || "none"}.`, "DECODE");
  }
  function executeStage() {
    const { opcode, args } = currentInstruction;
    const [a, b] = args;
    const read = value => isRegister(value) ? cpu.registers[value] : Number(value);
    switch (opcode) {
      case "MOV": {
        const value = read(b);
        cpu.registers[a] = value;
        cpu.aluOperation = `MOV ${a}, ${b}`;
        cpu.aluResult = value;
        break;
      }
      case "ADD": {
        const result = (cpu.registers[a] + cpu.registers[b]) & 255;
        cpu.registers[a] = result;
        cpu.zeroFlag = result === 0;
        cpu.aluOperation = `${a} + ${b}`;
        cpu.aluResult = result;
        break;
      }
      case "SUB": {
        const result = (cpu.registers[a] - cpu.registers[b] + 256) & 255;
        cpu.registers[a] = result;
        cpu.zeroFlag = result === 0;
        cpu.aluOperation = `${a} - ${b}`;
        cpu.aluResult = result;
        break;
      }
      case "LOAD":
        cpu.MAR = Number(b);
        cpu.MDR = cpu.memory[cpu.MAR];
        cpu.registers[a] = cpu.MDR;
        cpu.aluOperation = `LOAD ${a}, [${b}]`;
        cpu.aluResult = cpu.MDR;
        break;
      case "STORE":
        cpu.MAR = Number(b);
        cpu.MDR = cpu.registers[a];
        cpu.aluOperation = `STORE ${a}, [${b}]`;
        cpu.aluResult = cpu.MDR;
        break;
      case "JMP":
        cpu.PC = Number(a);
        cpu.aluOperation = `JMP ${a}`;
        cpu.aluResult = `PC = ${cpu.PC}`;
        break;
      case "JZ":
        cpu.aluOperation = `JZ ${a}`;
        cpu.aluResult = cpu.zeroFlag ? `PC = ${a}` : "Not taken";
        if (cpu.zeroFlag) cpu.PC = Number(a);
        break;
      case "HLT":
        cpu.aluOperation = "HALT";
        cpu.aluResult = "CPU stopped";
        break;
    }
    setStatus(`EXECUTE: ${opcode} operation processed.`);
    addLog(`Executed ${currentInstruction.text}.`, "EXECUTE");
  }
  function storeStage() {
    const { opcode, args } = currentInstruction;
    if (opcode === "STORE") {
      cpu.memory[Number(args[1])] = cpu.registers[args[0]];
      addLog(`Stored value ${cpu.memory[Number(args[1])]} at memory address ${args[1]}.`, "STORE");
    } else if (["MOV", "ADD", "SUB", "LOAD"].includes(opcode)) {
      addLog(`Updated register/memory data is reflected in the CPU state.`, "STORE");
    } else {
      addLog(`${opcode} instruction completed.`, "STORE");
    }
    cycleCount++;
    if (opcode === "HLT") {
      halted = true;
      setStatus("HLT: The CPU has halted. Program execution is complete.", "success");
      addLog("CPU halted successfully.", "HALT");
    } else {
      setStatus(`STORE: Instruction completed. PC is now ${cpu.PC}.`);
    }
    currentInstruction = null;
    currentStage = 0;
  }
  function nextStep() {
    if (!loaded || halted) return;
    if (currentStage === 0) {
      if (!fetchStage()) { updateUI(); return; }
      currentStage = 1;
      showStage("fetch");
    } else if (currentStage === 1) {
      decodeStage();
      currentStage = 2;
      showStage("decode");
    } else if (currentStage === 2) {
      executeStage();
      currentStage = 3;
      showStage("execute");
    } else {
      storeStage();
      showStage("store");
      if (!halted) setTimeout(() => { if (currentStage === 0) showStage(null); }, 350);
    }
    updateUI();
    if (halted) {
      $("stepBtn").disabled = true;
      $("runBtn").disabled = true;
    }
  }
  function stopRun() {
    running = false;
    if (runTimer) clearInterval(runTimer);
    runTimer = null;
    $("runBtn").textContent = "▶ Run All";
  }
  function runAll() {
    if (!loaded || halted) return;
    if (running) { stopRun(); setStatus("Automatic execution paused."); return; }
    running = true;
    $("runBtn").textContent = "Ⅱ Pause";
    runTimer = setInterval(() => {
      if (halted || !loaded) {
        stopRun();
        return;
      }
      nextStep();
      if (halted) stopRun();
    }, 550);
  }
  function reset() {
    stopRun();
    cpu = freshCPU();
    program = [];
    currentInstruction = null;
    currentStage = 0;
    halted = false;
    loaded = false;
    cycleCount = 0;
    $("stepBtn").disabled = true;
    $("runBtn").disabled = true;
    $("log").innerHTML = '<div class="empty-log">Execution messages will appear here.</div>';
    showStage(null);
    $("progressBar").style.width = "0%";
    setStatus("CPU reset. Load a program to begin.");
    updateUI();
  }

  $("program").addEventListener("input", () => {
    const count = $("program").value.split(/\r?\n/).filter(line => line.trim() && !line.trim().startsWith("#")).length;
    $("lineCount").textContent = `${count} instruction${count === 1 ? "" : "s"}`;
  });
  $("loadBtn").addEventListener("click", loadProgram);
  $("stepBtn").addEventListener("click", nextStep);
  $("runBtn").addEventListener("click", runAll);
  $("resetBtn").addEventListener("click", reset);
  $("exampleBtn").addEventListener("click", () => { $("program").value = exampleProgram; $("program").dispatchEvent(new Event("input")); });
  $("clearLogBtn").addEventListener("click", () => { $("log").innerHTML = '<div class="empty-log">Execution messages will appear here.</div>'; });

  reset();
})();