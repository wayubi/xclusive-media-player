// terminal.js - Functional terminal interface for real filesystem commands
import { state } from './state.js';
import { decodeBase64UTF8 } from './utils.js';
import { ico } from './icons.js';

let terminalActive = false;
let terminalElement = null;
let outputElement = null;
let inputElement = null;
let commandHistory = [];
let historyIndex = -1;
let previousMuteStates = new Map();
let currentDirectory = '/volumes';  // Web path like "/volumes" or "/videos/action"
let terminalMode = 'transparent'; // 'privacy' or 'transparent'
let availableScripts = []; // Store available script names
let sessionStart = 0;
let hudTimer = null;

const QUICK_COMMANDS = ['ls', 'pwd', 'cd ..', 'df -h', 'help', 'clear'];
const LOGO = [
  '██╗  ██╗ ██████╗██╗     ██╗   ██╗███████╗██╗██╗   ██╗███████╗',
  '╚██╗██╔╝██╔════╝██║     ██║   ██║██╔════╝██║██║   ██║██╔════╝',
  ' ╚███╔╝ ██║     ██║     ██║   ██║███████╗██║██║   ██║█████╗  ',
  ' ██╔██╗ ██║     ██║     ██║   ██║╚════██║██║╚██╗ ██╔╝██╔══╝  ',
  '██╔╝ ██╗╚██████╗███████╗╚██████╔╝███████║██║ ╚████╔╝ ███████╗',
  '╚═╝  ╚═╝ ╚═════╝╚══════╝ ╚═════╝ ╚══════╝╚═╝  ╚═══╝  ╚══════╝'
].join('\n');

function pad2(n) { return String(n).padStart(2, '0'); }

function updateHud() {
  if (!terminalElement) return;
  const now = new Date();
  const clock = terminalElement.querySelector('.t-clock');
  if (clock) clock.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  const secs = Math.floor((Date.now() - sessionStart) / 1000);
  const up = terminalElement.querySelector('.t-up');
  if (up) up.textContent = `${pad2(Math.floor(secs / 60))}:${pad2(secs % 60)}`;
  const lc = terminalElement.querySelector('.t-linecount');
  if (lc) lc.textContent = _terminalLineCount;
  const hc = terminalElement.querySelector('.t-histcount');
  if (hc) hc.textContent = commandHistory.length;
}

function setBusy(on) {
  if (!terminalElement) return;
  if (on) terminalElement.setAttribute('data-busy', '1');
  else terminalElement.removeAttribute('data-busy');
  const st = terminalElement.querySelector('.t-state');
  if (st) st.textContent = on ? 'Working' : 'Ready';
}

function runFromChip(cmd) {
  if (!inputElement) return;
  commandHistory.push(cmd);
  historyIndex = commandHistory.length;
  setBusy(true);
  Promise.resolve(processCommand(cmd)).finally(() => setBusy(false));
  inputElement.focus();
}

// No command whitelist - all commands go directly to shell

export function initTerminal() {
  // Load available scripts
  loadScripts();
}

async function loadScripts() {
  try {
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list_scripts' })
    });
    const data = await response.json();
    if (data.status === 'ok' && data.scripts) {
      availableScripts = data.scripts;
    }
  } catch (error) {
    console.error('Failed to load scripts:', error);
  }
}

export function toggleTerminal(startWebPath = null, mode = 'transparent') {
  if (terminalActive) {
    hideTerminal();
  } else {
    showTerminal(startWebPath, mode);
  }
}

export function isTerminalActive() {
  return terminalActive;
}

function showTerminal(startWebPath = null, mode = 'transparent') {
  if (!terminalElement) {
    createTerminal();
  }

  // Set the mode
  terminalMode = mode;
  terminalElement.setAttribute('data-mode', mode);

  // Set starting directory if provided
  // startWebPath is relative to /volumes (e.g., "unsorted/hdd-700G/youtube" or "")
  if (startWebPath !== null) {
    // Remove leading slash if present to avoid double slashes
    const cleanPath = startWebPath.replace(/^\//, '');
    currentDirectory = '/volumes' + (cleanPath ? '/' + cleanPath : '');
  }

  terminalElement.classList.add('active');
  terminalActive = true;

  // Mute all video/audio elements and save their previous state
  previousMuteStates.clear();
  document.querySelectorAll('video, audio').forEach(media => {
    previousMuteStates.set(media, media.muted);
    media.muted = true;
  });

  if (window.syncMuteIcons) {
    window.syncMuteIcons();
  }

  // Focus the input
  setTimeout(() => {
    if (inputElement) {
      inputElement.focus();
    }
  }, 100);

  // Show welcome message
  clearOutput();
  const logo = document.createElement('pre');
  logo.className = 'terminal-logo';
  logo.textContent = LOGO;
  outputElement.appendChild(logo);
  printToTerminal('secure terminal online  //  v2.0', 'success');
  printToTerminal('tap a chip below, or type "help".  Tab completes  /  Ctrl+R searches history.', 'info');
  printToTerminal('');
  updatePrompt();
  sessionStart = Date.now();
  updateHud();
  clearInterval(hudTimer);
  hudTimer = setInterval(updateHud, 1000);
}

function hideTerminal() {
  if (terminalElement) {
    closePopup();
    terminalElement.classList.remove('active');
    terminalElement.removeAttribute('data-mode');
  }
  terminalActive = false;
  terminalMode = 'transparent';
  clearInterval(hudTimer);
  hudTimer = null;

  // Restore previous mute states
  previousMuteStates.forEach((wasMuted, media) => {
    media.muted = wasMuted;
  });
  previousMuteStates.clear();

  // Update mute icons
  if (window.syncMuteIcons) {
    window.syncMuteIcons();
  }
}

function createTerminal() {
  terminalElement = document.createElement('div');
  terminalElement.id = 'terminal-overlay';
  terminalElement.innerHTML = `
    <div class="terminal-container">
      <div class="terminal-panel">
        <span class="t-corner tr"></span><span class="t-corner bl"></span>
        <div class="terminal-header">
          <span class="terminal-title">Xclusive // Terminal</span>
          <span class="terminal-meters">
            <span class="t-uptime">UP <b class="t-up">00:00</b></span>
            <span class="t-lines">LINES <b class="t-linecount">0</b></span>
            <span><b class="t-clock">--:--:--</b></span>
          </span>
          <span class="terminal-close" title="Close (Esc)">${ico('close')}</span>
        </div>
        <div class="terminal-output"></div>
        <div class="terminal-chips">
          ${QUICK_COMMANDS.map(c => `<button type="button" class="terminal-chip" data-cmd="${c}">${c}</button>`).join('')}
          <span class="terminal-chips-sep"></span>
          <button type="button" class="terminal-chip tool" data-action="complete" title="Complete (Tab)">${ico('go')}complete</button>
          <button type="button" class="terminal-chip tool" data-action="history" title="Search history (Ctrl+R)">${ico('history')}history</button>
        </div>
        <div class="terminal-input-line">
          <div class="terminal-pop" hidden></div>
          <span class="terminal-prompt">root@xclusive:~$</span>
          <input type="text" class="terminal-input" placeholder="type a command, or tap a chip" spellcheck="false" autocomplete="off" autocapitalize="off">
        </div>
        <div class="terminal-status">
          <span class="t-path"></span>
          <span class="t-hist">HIST <b class="t-histcount">0</b></span>
          <span class="t-mode"></span>
          <span class="t-state">Ready</span>
        </div>
      </div>
    </div>
  `;
  
  document.body.appendChild(terminalElement);
  
  outputElement = terminalElement.querySelector('.terminal-output');
  inputElement = terminalElement.querySelector('.terminal-input');
  
  // Handle input
  inputElement.addEventListener('keydown', (e) => {
    if (pop && handlePopupKey(e)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      e.stopPropagation();
      startHistorySearch();
      return;
    }
    if (e.key === 'Enter') {
      const command = inputElement.value.trim();
      if (command) {
        commandHistory.push(command);
        if (commandHistory.length > 500) commandHistory.shift();
        historyIndex = commandHistory.length;
        setBusy(true);
        Promise.resolve(processCommand(command)).finally(() => setBusy(false));
      }
      inputElement.value = '';
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (historyIndex > 0) {
        historyIndex--;
        inputElement.value = commandHistory[historyIndex];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex < commandHistory.length - 1) {
        historyIndex++;
        inputElement.value = commandHistory[historyIndex];
      } else {
        historyIndex = commandHistory.length;
        inputElement.value = '';
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideTerminal();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      handleTabCompletion();
    }
  });
  
  // Re-filter history while typing in search mode
  inputElement.addEventListener('input', () => {
    if (pop && pop.mode === 'hist') {
      pop.items = histMatches(inputElement.value);
      pop.index = 0;
      renderPopup();
    } else if (pop) {
      closePopup();
    }
  });

  // Keep focus in the input while clicking list rows, then pick the row
  const popup = terminalElement.querySelector('.terminal-pop');
  popup.addEventListener('mousedown', (e) => e.preventDefault());
  popup.addEventListener('click', (e) => {
    const row = e.target.closest('.tp-item');
    if (!row || !pop) return;
    pop.index = Number(row.dataset.i);
    if (pop.mode === 'tab') { applyTabItem(); closePopup(); }
    else acceptHistory();
    inputElement.focus();
  });

  // Quick-command chips and click-to-reuse on echoed commands
  terminalElement.addEventListener('click', (e) => {
    const chip = e.target.closest && e.target.closest('.terminal-chip');
    if (chip && chip.dataset.action === 'complete') { handleTabCompletion(); inputElement.focus(); return; }
    if (chip && chip.dataset.action === 'history') { startHistorySearch(); return; }
    if (chip) { runFromChip(chip.dataset.cmd); return; }
    const line = e.target.closest && e.target.closest('.terminal-line.cmd');
    if (line && line.dataset.cmd) {
      inputElement.value = line.dataset.cmd;
      inputElement.focus();
    }
  });

  // Handle close button
  const closeBtn = terminalElement.querySelector('.terminal-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', hideTerminal);
  }
  
  // Handle ESC on the terminal container
  terminalElement.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideTerminal();
    }
  });
  
  // Focus input when clicking anywhere in terminal
  terminalElement.addEventListener('click', (e) => {
    if (e.target === terminalElement || e.target.classList.contains('terminal-container') || 
        e.target.classList.contains('terminal-output')) {
      inputElement.focus();
    }
  });
}

function updatePrompt() {
  if (!inputElement) return;
  const promptEl = terminalElement.querySelector('.terminal-prompt');
  if (promptEl) {
    // Shorten the path for display
    let displayPath = currentDirectory;
    if (displayPath.startsWith('/volumes')) {
      displayPath = displayPath.replace('/volumes', '~');
    }
    promptEl.textContent = '';
    const parts = [['p-user', 'root'], ['p-host', '@xclusive'], ['p-sym', ':'], ['p-path', displayPath], ['p-sym', '$']];
    parts.forEach(([cls, txt]) => {
      const sp = document.createElement('span');
      sp.className = cls;
      sp.textContent = txt;
      promptEl.appendChild(sp);
    });
    const pathEl = terminalElement.querySelector('.t-path');
    if (pathEl) pathEl.textContent = currentDirectory;
    const modeEl = terminalElement.querySelector('.t-mode');
    if (modeEl) modeEl.textContent = terminalMode === 'privacy' ? 'Privacy' : 'Live';
  }
}

const MAX_TERMINAL_LINES = 500;
let _terminalLineCount = 0;

function printToTerminal(text, type = '') {
  if (!outputElement) return;
  
  const fragment = document.createDocumentFragment();
  const lines = text.split('\n');
  lines.forEach(line => {
    const lineEl = document.createElement('div');
    lineEl.className = 'terminal-line';
    if (type) lineEl.classList.add(type);
    lineEl.textContent = line;
    fragment.appendChild(lineEl);
  });
  outputElement.appendChild(fragment);
  
  _terminalLineCount += lines.length;
  if (_terminalLineCount > MAX_TERMINAL_LINES) {
    const excess = _terminalLineCount - MAX_TERMINAL_LINES;
    for (let i = 0; i < excess; i++) {
      if (outputElement.firstChild) outputElement.removeChild(outputElement.firstChild);
    }
    _terminalLineCount = MAX_TERMINAL_LINES;
  }
  
  outputElement.scrollTop = outputElement.scrollHeight;
}

function clearOutput() {
  if (!outputElement) return;
  outputElement.innerHTML = '';
  _terminalLineCount = 0;
}

async function processCommand(commandLine) {
  // Echo the command
  printToTerminal(`${terminalElement.querySelector('.terminal-prompt').textContent} ${commandLine}`, 'cmd');
  if (outputElement.lastElementChild) outputElement.lastElementChild.dataset.cmd = commandLine;
  
  // Handle local commands that don't need shell
  const trimmedCmd = commandLine.trim().toLowerCase();
  const firstWord = trimmedCmd.split(/\s+/)[0];
  
  switch (firstWord) {
    case 'help':
    case '?':
      showHelp();
      return;
      
    case 'clear':
    case 'cls':
      clearOutput();
      return;
      
    case 'exit':
    case 'quit':
    case 'q':
      printToTerminal('Closing terminal...', 'info');
      setTimeout(() => hideTerminal(), 300);
      return;
      
      
    case 'cd':
      handleCdCommand(commandLine);
      return;
  }
  
  // Check if this is a fast command that should run synchronously
  const fastCommands = ['ls', 'cat', 'pwd', 'echo', 'mkdir', 'rmdir', 'touch', 'rm', 'cp', 'mv', 'find', 'head', 'tail', 'grep', 'du', 'df', 'which', 'file', 'stat', 'wc', 'sort', 'uniq', 'cut', 'awk', 'sed'];
  const firstArg = trimmedCmd.split(/\s+/)[0];
  
  if (fastCommands.includes(firstArg)) {
    await runSyncCommand(commandLine);
  } else {
    await runStreamingCommand(commandLine);
  }
}

function parseCommand(commandLine) {
  const args = [];
  let current = '';
  let inQuotes = false;
  let quoteChar = '';
  
  for (let i = 0; i < commandLine.length; i++) {
    const char = commandLine[i];
    
    if ((char === '"' || char === "'") && !inQuotes) {
      inQuotes = true;
      quoteChar = char;
    } else if (char === quoteChar && inQuotes) {
      inQuotes = false;
      quoteChar = '';
    } else if (char === ' ' && !inQuotes) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }
  
  if (current) {
    args.push(current);
  }
  
  return args;
}

function showHelp() {
  printToTerminal('');
  printToTerminal('AVAILABLE COMMANDS:', 'success');
  printToTerminal('');
  printToTerminal('Filesystem Commands:', 'info');
  printToTerminal('  ls [path]          - List directory contents');
  printToTerminal('  cd <path>          - Change directory');
  printToTerminal('  pwd                - Print working directory');
  printToTerminal('  cat <file>         - Display file contents');
  printToTerminal('  mkdir <dir>        - Create directory');
  printToTerminal('  cp <src> <dst>     - Copy file');
  printToTerminal('  mv <src> <dst>     - Move/rename file');
  printToTerminal('  rm <file>          - Remove file');
  printToTerminal('  rmdir <dir>        - Remove empty directory');
  printToTerminal('');
  printToTerminal('Terminal Commands:', 'info');
  printToTerminal('  help               - Show this help message');
  printToTerminal('  clear              - Clear terminal screen');
  printToTerminal('  exit               - Close terminal');
  printToTerminal('  whoami             - Display current user');
  printToTerminal('  matrix             - Matrix rain effect');
  printToTerminal('');
  printToTerminal('SHELL COMMANDS:', 'info');
  printToTerminal('  Any bash command works: ls -la, cat file.txt, grep pattern files');
  printToTerminal('  Pipes and redirects: ls -la | grep mp4, cat file > output.txt');
  printToTerminal('  ffmpeg, ffprobe, and custom scripts available');
  printToTerminal('');
  printToTerminal('Built-in Commands:', 'info');
  printToTerminal('  cd <path>          - Change directory');
  printToTerminal('  pwd                - Print working directory');
  printToTerminal('  clear              - Clear terminal screen');
  printToTerminal('  exit               - Close terminal');
  printToTerminal('  help               - Show this help message');
  printToTerminal('');
  printToTerminal('Notes:', 'warning');
  printToTerminal('  - Full bash shell with pipes, wildcards, and redirects');
  printToTerminal('  - All paths relative to current directory');
  printToTerminal('  - Runs as a full shell on the server (starts in /volumes) - not a sandbox');
  printToTerminal('  - All commands have audit trail in /var/www/jobs');
  printToTerminal('');
  printToTerminal('Video Dedup Commands:', 'info');
  printToTerminal('  video-dedup . [--dry-run] [--include-subfolders] [--detect-upscaling]');
  printToTerminal('  video-dedup-delete . [--confirm]');
  printToTerminal('  video-dedup-restore .');
  printToTerminal('');
  
  // Show available scripts if any
  if (availableScripts.length > 0) {
    printToTerminal('Available Scripts:', 'info');
    availableScripts.forEach(script => {
      printToTerminal(`  ${script}`);
    });
    printToTerminal('');
  }
}

async function runScript(scriptName, args) {
  printToTerminal(`Running script: ${scriptName}...`, 'info');
  printToTerminal('');
  
  try {
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'terminal',
        script: scriptName,
        args: args,
        currentDir: currentDirectory
      })
    });
    
    // Read the stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      const text = decoder.decode(value, { stream: true });
      if (text) {
        printToTerminal(text);
      }
    }
    
    printToTerminal('');
    printToTerminal(`Script completed: ${scriptName}`, 'success');
  } catch (error) {
    printToTerminal(`Error running script: ${error.message}`, 'error');
  }
}

async function handleCdCommand(commandLine) {
  try {
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'terminal',
        command: commandLine,
        currentDir: currentDirectory,
        sync: true
      })
    });
    
    const data = await response.json();
    
    if (data.error) {
      printToTerminal(data.error, 'error');
    } else if (data.output) {
      const output = decodeBase64UTF8(data.output);
      if (output.trim()) {
        printToTerminal(output, 'error');
      }
    }
    
    if (data.currentDir) {
      currentDirectory = data.currentDir;
      updatePrompt();
    }
  } catch (error) {
    printToTerminal(`Error: ${error.message}`, 'error');
  }
}

async function runSyncCommand(commandLine) {
  try {
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'terminal',
        command: commandLine,
        currentDir: currentDirectory,
        sync: true
      })
    });
    
    const data = await response.json();
    
    if (data.error) {
      printToTerminal(data.error, 'error');
    } else if (data.output) {
      printToTerminal(decodeBase64UTF8(data.output));
    }
  } catch (error) {
    printToTerminal(`Error: ${error.message}`, 'error');
  }
}

async function runFfmpegCommand(cmd, args, fullCommandLine) {
  printToTerminal(`Running ${cmd}...`, 'info');
  
  try {
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'terminal',
        command: cmd,
        args: args,
        fullCommand: fullCommandLine,
        currentDir: currentDirectory
      })
    });
    
    // Read the stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      const text = decoder.decode(value, { stream: true });
      if (text) {
        printToTerminal(text);
      }
    }
    
    printToTerminal('');
    printToTerminal(`${cmd} completed`, 'success');
  } catch (error) {
    printToTerminal(`Error running ${cmd}: ${error.message}`, 'error');
  }
}

async function runStreamingCommand(commandLine) {
  printToTerminal(`Starting streaming execution...`, 'info');
  printToTerminal('');
  
  try {
    // First, start the background job
    const response = await fetch('/api.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'terminal',
        command: commandLine,
        currentDir: currentDirectory
      })
    });
    
    const data = await response.json();
    
    if (data.error) {
      printToTerminal(data.error, 'error');
      return;
    }
    
    if (!data.jobId) {
      printToTerminal('Failed to start streaming job', 'error');
      return;
    }
    
    const jobId = data.jobId;
    printToTerminal(`Job started: ${jobId}`, 'info');
    printToTerminal('Streaming output...', 'info');
    printToTerminal('');
    
    // Use polling fallback instead of EventSource for better compatibility
    let pollingInterval = null;
    let jobFinished = false;
    let lastOutputLength = 0;
    
    async function pollOutput() {
      try {
        const response = await fetch(`/api.php?stream=1&jobId=${encodeURIComponent(jobId)}`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' }
        });
        
        const text = await response.text();
        
        if (!response.ok || !text.trim()) {
          return;
        }
        
        const result = JSON.parse(text);
        
        // Print only the delta (new output since last poll)
        if (result.output) {
          const output = decodeBase64UTF8(result.output);
          if (output && output.length > lastOutputLength) {
            const delta = output.substring(lastOutputLength);
            printToTerminal(delta);
            lastOutputLength = output.length;
          }
        }
        
        // Only handle completion once
        if (result.done && !jobFinished) {
          jobFinished = true;
          clearInterval(pollingInterval);
          printToTerminal('');
          printToTerminal(`Exit code: ${result.exitCode}`, result.exitCode === 0 ? 'success' : 'error');
          printToTerminal('Stream completed', 'info');
        }
      } catch (error) {
        // Silent fail on polling errors
      }
    }
    
    let maxPolls = 7200; // 30 minutes max
    let pollCount = 0;
    
    // Start polling - first poll happens at 1 second, then every second
    pollingInterval = setInterval(() => {
      pollCount++;
      if (pollCount >= maxPolls || jobFinished) {
        // Final poll to capture any remaining output
        if (!jobFinished) {
          pollOutput();
        }
        clearInterval(pollingInterval);
        if (!jobFinished && pollCount >= maxPolls) {
          printToTerminal('Polling timeout', 'error');
        }
      } else {
        pollOutput();
      }
    }, 1000);
    
  } catch (error) {
    printToTerminal(`Error starting streaming: ${error.message}`, 'error');
  }
}
// Export for use in events.js
export { hideTerminal };

// ---------------------------------------------------------------------------
// Completion popup and history search share one floating list.
// ---------------------------------------------------------------------------
const BUILTIN_COMMANDS = [
  'help', 'clear', 'exit', 'cd', 'ls', 'pwd', 'cat', 'mkdir', 'rmdir', 'cp', 'mv', 'rm',
  'touch', 'find', 'grep', 'du', 'df', 'head', 'tail', 'wc', 'stat', 'file', 'echo',
  'ffmpeg', 'ffprobe', 'video-dedup', 'video-dedup-delete', 'video-dedup-restore'
];

// pop: null, or { mode: 'tab' | 'hist', items, index, ... }
let pop = null;

function popEl() { return terminalElement.querySelector('.terminal-pop'); }

function closePopup() {
  pop = null;
  if (!terminalElement) return;
  const el = popEl();
  if (el) { el.hidden = true; el.textContent = ''; }
  terminalElement.removeAttribute('data-rs');
  if (inputElement) inputElement.placeholder = 'type a command, or tap a chip';
}

function renderPopup() {
  const el = popEl();
  if (!el || !pop) return;
  el.textContent = '';
  if (pop.mode === 'hist') {
    const head = document.createElement('div');
    head.className = 'tp-head';
    head.textContent = pop.items.length
      ? 'History  ·  ' + pop.items.length + (pop.items.length === 1 ? ' match' : ' matches')
      : 'History  ·  no match';
    el.appendChild(head);
  }
  pop.items.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'tp-item' + (i === pop.index ? ' on' : '');
    row.dataset.i = i;
    row.dataset.kind = it.kind || '';
    row.insertAdjacentHTML('afterbegin', ico(it.icon || 'chevron'));
    const label = document.createElement('span');
    label.className = 'tp-label';
    label.textContent = it.label;
    row.appendChild(label);
    el.appendChild(row);
  });
  el.hidden = false;
  const on = el.querySelector('.tp-item.on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function setCaretEnd() {
  inputElement.selectionStart = inputElement.selectionEnd = inputElement.value.length;
}

// Put the selected tab-completion item into the input.
function applyTabItem() {
  const it = pop.items[pop.index];
  const text = pop.prefix + it.insert;
  inputElement.value = text + pop.suffix;
  inputElement.selectionStart = inputElement.selectionEnd = text.length;
}

function moveSelection(delta) {
  if (!pop || !pop.items.length) return;
  const n = pop.items.length;
  pop.index = pop.index < 0 ? (delta > 0 ? 0 : n - 1) : (pop.index + delta + n) % n;
  if (pop.mode === 'tab') applyTabItem();
  renderPopup();
}

// ---- history search (Ctrl+R) ----
function histMatches(query) {
  const q = query.trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (let i = commandHistory.length - 1; i >= 0 && out.length < 40; i--) {
    const c = commandHistory[i];
    if (seen.has(c)) continue;
    seen.add(c);
    if (!q || c.toLowerCase().includes(q)) out.push({ label: c, insert: c, icon: 'history', kind: 'hist' });
  }
  return out;
}

function startHistorySearch() {
  if (!inputElement) return;
  if (pop && pop.mode === 'hist') { moveSelection(1); return; }
  closePopup();
  pop = { mode: 'hist', original: inputElement.value, items: [], index: 0 };
  inputElement.value = '';
  inputElement.placeholder = 'search history…';
  terminalElement.setAttribute('data-rs', '1');
  pop.items = histMatches('');
  renderPopup();
  inputElement.focus();
}

function acceptHistory() {
  const it = pop.items[pop.index];
  const value = it ? it.insert : pop.original;
  closePopup();
  inputElement.value = value;
  setCaretEnd();
}

// Returns true when the popup consumed the key.
function handlePopupKey(e) {
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return true;
  if (pop.mode === 'tab') {
    if (e.key === 'Tab') { e.preventDefault(); moveSelection(e.shiftKey ? -1 : 1); return true; }
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); return true; }
    if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); return true; }
    if (e.key === 'Enter') { e.preventDefault(); closePopup(); return true; }
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      inputElement.value = pop.original;
      closePopup();
      return true;
    }
    closePopup();
    return false;
  }
  // history search
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    const original = pop.original;
    closePopup();
    inputElement.value = original;
    return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); acceptHistory(); return true; }
  if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(1); return true; }
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(-1); return true; }
  return false; // typing edits the query; the input listener re-filters
}

// ---- tab completion ----
// Last space that is not escaped with a backslash.
function lastUnescapedSpace(text) {
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ' ' && text[i - 1] !== '\\') return i;
  }
  return -1;
}

function shQuote(str) { return "'" + str.replace(/'/g, "'\\''") + "'"; }
function escapeName(name) { return name.replace(/([ '"()&;$`!#*?\[\]{}<>|\\])/g, '\\$1'); }

async function listDirectory(dirPart) {
  const cmd = dirPart ? `ls -la -- ${shQuote(dirPart)}` : 'ls -la';
  const response = await fetch('/api.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'terminal', command: cmd, currentDir: currentDirectory, sync: true })
  });
  const data = await response.json();
  if (data.error || !data.output) return [];
  const entries = [];
  for (const line of decodeBase64UTF8(data.output).split('\n')) {
    if (!line.trim() || line.startsWith('total')) continue;
    const m = line.match(/^([-drwxsStTl+]{10})\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\w{3})\s+(\d{1,2})\s+(\d{1,2}:\d{2}|\d{4})\s+(.+)$/);
    if (!m) continue;
    let name = m[9].replace(/\/$/, '');
    if (name === '.' || name === '..') continue;
    if (m[1][0] === 'l') name = name.split(' -> ')[0];
    entries.push({ name, dir: m[1][0] === 'd' });
  }
  return entries;
}

async function handleTabCompletion() {
  if (!inputElement) return;
  const value = inputElement.value;
  const cursor = inputElement.selectionStart == null ? value.length : inputElement.selectionStart;
  const before = value.substring(0, cursor);
  const suffix = value.substring(cursor);
  const sp = lastUnescapedSpace(before);

  let prefix, items;

  if (sp === -1) {
    // First word: command or script name
    prefix = '';
    const partial = before.toLowerCase();
    const names = [...new Set([...BUILTIN_COMMANDS, ...availableScripts])];
    items = names
      .filter(n => n.toLowerCase().startsWith(partial))
      .sort()
      .map(n => ({
        label: n, insert: n + ' ',
        icon: availableScripts.includes(n) ? 'bolt' : 'chevron',
        kind: availableScripts.includes(n) ? 'script' : 'cmd'
      }));
  } else {
    prefix = before.substring(0, sp + 1);
    const word = before.substring(sp + 1).replace(/\\(.)/g, '$1');
    const slash = word.lastIndexOf('/');
    const dirPart = slash === -1 ? '' : word.substring(0, slash + 1);
    const namePart = slash === -1 ? word : word.substring(slash + 1);
    let entries;
    try { entries = await listDirectory(dirPart); } catch (err) { console.error('Tab completion error:', err); return; }
    // The input may have changed while the listing was loading
    if (inputElement.value !== value) return;
    const showHidden = namePart.startsWith('.');
    items = entries
      .filter(e => e.name.toLowerCase().startsWith(namePart.toLowerCase()) && (showHidden || !e.name.startsWith('.')))
      .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name))
      .map(e => ({
        label: e.name + (e.dir ? '/' : ''),
        insert: escapeName(dirPart + e.name) + (e.dir ? '/' : ''),
        icon: e.dir ? 'folder' : 'file',
        kind: e.dir ? 'dir' : 'file'
      }));
  }

  if (!items.length) { closePopup(); return; }

  const apply = (text) => {
    inputElement.value = prefix + text + suffix;
    inputElement.selectionStart = inputElement.selectionEnd = (prefix + text).length;
  };

  if (items.length === 1) { closePopup(); apply(items[0].insert); return; }

  // Several matches: extend to the common prefix first, then open the list
  const typed = before.substring(sp + 1);
  const common = findCommonPrefix(items.map(i => i.insert.replace(/ $/, '')));
  if (common.length > typed.length && (sp === -1 || common.startsWith(typed))) {
    apply(common);
    // keep the list open for the next choice
    pop = { mode: 'tab', items, index: -1, prefix, suffix, original: value };
    renderPopup();
    return;
  }

  pop = { mode: 'tab', items, index: -1, prefix, suffix, original: value };
  renderPopup();
}

function findCommonPrefix(strings) {
  if (strings.length === 0) return '';
  let prefix = strings[0];
  for (const s of strings) {
    let i = 0;
    while (i < prefix.length && i < s.length && prefix[i] === s[i]) i++;
    prefix = prefix.substring(0, i);
    if (!prefix) break;
  }
  return prefix;
}
