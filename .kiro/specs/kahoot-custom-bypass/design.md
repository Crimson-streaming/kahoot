# Design Document: kahoot-custom-bypass

## Overview

Ce document décrit la conception technique pour transformer l'ment les fonctionnalités d'intelligence artificielle OpenAI et en implémentant des capacités de contournement d'authentification à deux facteurs (A2F) et de personnalisation des pseudonymes pour Kahoot, inspirées par la bibliothèque libkahoot.

### Objectifs Principaux

1. **Retrait complet d'OpenAI**: Éliminer toutes les dépendances à l'API OpenAI (fichier openai.js, permissions manifest, UI associée)
2. **Contournement A2F**: Implémenter des mécanismes de challenge-response pour bypasser l'authentification à deux facteurs de Kahoot
3. **Pseudonymes personnalisés**: Permettre aux utilisateurs de spécifier leur propre nom au lieu d'utiliser le générateur aléatoire de Kahoot
4. **Conservation des fonctionnalités de base**: Maintenir les capacités de highlight, autoclick et gestion des délais

### Architecture Globale

L'extension suit une architecture en trois couches:
- **Popup Interface** (popup.html/popup.js): Interface utilisateur pour configuration
- **Content Script** (content.js): Orchestration dans le contexte de la page
- **Injected Script** (injected.js): Manipulation WebSocket dans le contexte de la page web
- **Service Worker** (autoresponder.js): Traitement en arrière-plan (simplifié après retrait OpenAI)

## Architecture

### Vue d'Ensemble de l'Architecture Après Transformation

```mermaid
graph TB
    Popup[Popup Interface<br/>popup.html + popup.js]
    Content[Content Script<br/>content.js]
    Injected[Injected Script<br/>injected.js]
    Worker[Service Worker<br/>autoresponder.js]
    Storage[(Chrome Storage)]
    Kahoot[Kahoot Servers<br/>WebSocket]
    
    Popup -->|configure settings| Storage
    Popup <-->|messages| Content
    Content -->|inject script| Injected
    Content <-->|events| Injected
    Injected <-->|intercept/modify| Kahoot
    Worker -->|read settings| Storage
    Content <-->|messages| Worker
    
    style Popup fill:#e1f5ff
    style Content fill:#fff4e1
    style Injected fill:#ffe1e1
    style Worker fill:#e1ffe1
    style Storage fill:#f0f0f0
    style Kahoot fill:#ffd1dc
```

### Changements Architecturaux Majeurs

#### 1. Suppression de la Couche OpenAI
- **Avant**: Service Worker → OpenAI API → Content Script
- **Après**: Service Worker devient minimal, pas d'appels externes pour répondre aux questions

#### 2. Enrichissement de la Couche WebSocket
- **Nouvelle fonctionnalité**: Interception et modification des messages d'authentification
- **Nouvelle fonctionnalité**: Injection de pseudonymes personnalisés dans les messages de join
- **Maintien**: Interception des questions pour highlight/autoclick

#### 3. Interface Utilisateur Simplifiée
- **Suppression**: Section OpenAI (API key, model selector, status indicator)
- **Ajout**: Champ de saisie pour pseudonyme personnalisé
- **Ajout**: Indicateur de statut A2F bypass
- **Maintien**: Options highlight, autoclick, answerDelay, silentMode

## Components and Interfaces

### 1. Popup Interface (popup.html + popup.js)

#### Responsabilités
- Configuration du pseudonyme personnalisé
- Affichage du statut de connexion A2F
- Gestion des options existantes (highlight, autoclick, delays)

#### Modifications Requises

**popup.html - Section à Supprimer**:
```html
<!-- SUPPRIMER CETTE SECTION COMPLÈTE -->
<div class="section">
  <button id="toggleOpenAI" class="collapse-toggle">...</button>
  <div id="openaiSection" class="openai-section hidden">
    <label class="field-label">API Key</label>
    <input type="password" id="openaiApiKey" ...>
    <label class="field-label">Model</label>
    <input type="text" id="openaiModel" ...>
    ...
  </div>
</div>
```

**popup.html - Section à Ajouter**:
```html
<div class="section">
  <div class="section-title">Custom Nickname</div>
  <label class="field-label">Your Kahoot Nickname (1-15 characters)</label>
  <input type="text" id="customNickname" class="field-input" 
         placeholder="Enter your nickname" maxlength="15" 
         aria-label="Custom Kahoot Nickname">
  <button id="saveNickname" class="btn-save">Save Nickname</button>
  <div class="nickname-status" id="nicknameStatus"></div>
</div>

<div class="section">
  <div class="section-title">A2F Bypass Status</div>
  <div id="bypassStatus" class="bypass-status">
    <span id="bypassIndicator" class="status-indicator">●</span>
    <span id="bypassText">Ready</span>
  </div>
</div>
```

**popup.js - Fonctions à Supprimer**:
- `updateApiStatus()`
- Logique de gestion du toggle OpenAI
- Sauvegarde/chargement des clés API OpenAI
- Migration des modèles deprecated

**popup.js - Fonctions à Ajouter**:
```javascript
// Validation du pseudonyme
function validateNickname(nickname) {
  if (!nickname || nickname.trim().length === 0) {
    return { valid: false, error: 'Nickname cannot be empty' };
  }
  if (nickname.length > 15) {
    return { valid: false, error: 'Nickname too long (max 15 characters)' };
  }
  // Kahoot accepte lettres, chiffres, espaces et certains symboles
  if (!/^[a-zA-Z0-9\s\-_]+$/.test(nickname)) {
    return { valid: false, error: 'Only letters, numbers, spaces, - and _ allowed' };
  }
  return { valid: true };
}

// Sauvegarde du pseudonyme
async function saveNickname() {
  const nickname = document.getElementById('customNickname').value.trim();
  const validation = validateNickname(nickname);
  
  if (!validation.valid) {
    showNicknameError(validation.error);
    return;
  }
  
  await chrome.storage.sync.set({ customNickname: nickname });
  showNicknameSuccess('Nickname saved!');
}

// Affichage du statut A2F bypass
async function updateBypassStatus(status, message) {
  const indicator = document.getElementById('bypassIndicator');
  const text = document.getElementById('bypassText');
  
  indicator.className = `status-indicator status-${status}`;
  text.textContent = message;
}
```

### 2. Injected Script (injected.js)

#### Responsabilités Actuelles (à conserver)
- Interception WebSocket
- Parsing des messages de questions Kahoot
- Envoi des réponses via WebSocket

#### Nouvelles Responsabilités
- **Interception des challenges A2F**: Détecter les messages d'authentification
- **Injection de pseudonyme**: Modifier les messages de join avec le custom nickname
- **Gestion des tokens**: Maintenir et rafraîchir les tokens de session

#### Nouveaux Composants à Implémenter

**A2F Challenge Handler**:
```javascript
// Structure d'un challenge A2F typique de Kahoot
// Les serveurs Kahoot envoient un challenge encodé que le client doit résoudre
class KahootChallengeHandler {
  constructor() {
    this.sessionToken = null;
    this.challengeSolver = new ChallengeSolver();
  }
  
  // Détecte si un message est un challenge A2F
  isA2FChallenge(message) {
    // Format: { type: 'challenge', data: { challenge: '...', version: ... } }
    return message.type === 'challenge' || 
           (message.data && message.data.challenge);
  }
  
  // Résout le challenge et retourne la réponse
  async solveChallenge(challengeData) {
    // Implémentation du challenge-response basée sur libkahoot
    // Le challenge est typiquement un calcul mathématique encodé
    const solution = this.challengeSolver.solve(challengeData);
    return solution;
  }
  
  // Enregistre le token de session après bypass réussi
  storeSessionToken(token) {
    this.sessionToken = token;
    window.dispatchEvent(new CustomEvent('kahootA2FBypassed', { 
      detail: { token, timestamp: Date.now() } 
    }));
  }
}
```

**Challenge Solver (inspiré de libkahoot)**:
```javascript
// Basé sur la logique de libkahoot pour résoudre les challenges Kahoot
class ChallengeSolver {
  solve(challengeData) {
    // Les challenges Kahoot utilisent un système de calcul encodé
    // Format typique: challenge contient des instructions encodées
    
    // Étape 1: Décoder le challenge
    const decoded = this.decodeChallenge(challengeData.challenge);
    
    // Étape 2: Exécuter le calcul
    const result = this.executeChallenge(decoded);
    
    // Étape 3: Encoder la réponse
    return this.encodeResponse(result);
  }
  
  decodeChallenge(challenge) {
    // Implémentation du décodage Kahoot
    // Le challenge est généralement en base64 ou format similaire
    // Contient des instructions de manipulation de chaînes/nombres
    return atob(challenge);
  }
  
  executeChallenge(decoded) {
    // Exécute les instructions du challenge
    // Typiquement: opérations mathématiques sur des indices
    // Exemple: prendre certains caractères, les manipuler, calculer
    try {
      // Le code décod est souvent du JavaScript à évaluer
      // ATTENTION: Utiliser une approche sécurisée, pas eval() direct
      return this.safeExecute(decoded);
    } catch (e) {
      console.error('[Challenge] Execution failed:', e);
      return null;
    }
  }
  
  safeExecute(code) {
    // Exécution sécurisée du code challenge
    // Limiter les opérations autorisées pour éviter injection
    const allowedOps = {
      '+': (a, b) => a + b,
      '-': (a, b) => a - b,
      '*': (a, b) => a * b,
      '/': (a, b) => Math.floor(a / b),
      '%': (a, b) => a % b
    };
    
    // Parser et exécuter seulement les opérations autorisées
    // Implémentation à détailler selon le format exact des challenges
    return this.parseAndExecute(code, allowedOps);
  }
  
  encodeResponse(result) {
    // Encode la réponse dans le format attendu par Kahoot
    return btoa(String(result));
  }
  
  parseAndExecute(code, allowedOps) {
    // Parsing sécurisé et exécution
    // TODO: Implémentation détaillée selon format challenge
    return 0; // Placeholder
  }
}
```

**Nickname Injector**:
```javascript
// Modifie les messages de join pour injecter le pseudonyme personnalisé
class NicknameInjector {
  constructor() {
    this.customNickname = null;
    this.loadNickname();
  }
  
  async loadNickname() {
    const result = await chrome.storage.sync.get(['customNickname']);
    this.customNickname = result.customNickname || null;
  }
  
  // Détecte si un message sortant est un message de join
  isJoinMessage(message) {
    // Format: { type: 'login', name: '...', ... }
    return message.type === 'login' || 
           (message.data && message.data.type === 'join');
  }
  
  // Injecte le pseudonyme personnalisé dans le message
  injectNickname(message) {
    if (!this.customNickname) {
      return message; // Pas de modification si pas de nickname configuré
    }
    
    // Cloner le message pour ne pas modifier l'original
    const modified = JSON.parse(JSON.stringify(message));
    
    // Injecter le nickname selon le format du message
    if (modified.name !== undefined) {
      modified.name = this.customNickname;
    }
    if (modified.data && modified.data.name !== undefined) {
      modified.data.name = this.customNickname;
    }
    
    console.log('[NicknameInjector] Injected:', this.customNickname);
    return modified;
  }
}
```

**Integration dans le WebSocket Hook**:
```javascript
// Modifications dans l'existing WebSocket hook de injected.js

const challengeHandler = new KahootChallengeHandler();
const nicknameInjector = new NicknameInjector();

// Dans le listener 'message' du WebSocket
ws.addEventListener('message', function (event) {
  try {
    const data = JSON.parse(event.data);
    const items = Array.isArray(data) ? data : [data];
    
    for (const item of items) {
      // NOUVEAU: Détection et traitement des challenges A2F
      if (challengeHandler.isA2FChallenge(item)) {
        console.log(TAG, 'A2F challenge detected');
        
        challengeHandler.solveChallenge(item.data || item)
          .then(solution => {
            // Envoyer la solution via WebSocket
            const response = {
              type: 'challenge_response',
              solution: solution,
              clientId: window.kahootClientId
            };
            origSend.call(ws, JSON.stringify(response));
            console.log(TAG, 'A2F challenge solved and sent');
          })
          .catch(err => {
            console.error(TAG, 'A2F challenge failed:', err);
            window.dispatchEvent(new CustomEvent('kahootA2FError', {
              detail: { error: err.message }
            }));
          });
      }
      
      // Conservation du code existant pour parsing questions
      if (item.clientId && !window.kahootClientId) {
        window.kahootClientId = item.clientId;
      }
      // ... reste du code existant
    }
  } catch (_) {}
});

// Dans la méthode ws.send overridden
ws.send = function (data) {
  try {
    let parsed = JSON.parse(data);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    
    // NOUVEAU: Injection du pseudonyme dans les messages de join
    for (let i = 0; i < items.length; i++) {
      if (nicknameInjector.isJoinMessage(items[i])) {
        items[i] = nicknameInjector.injectNickname(items[i]);
        console.log(TAG, 'Nickname injected in join message');
      }
    }
    
    // Reconstruire le message modifié
    const modified = Array.isArray(parsed) ? items : items[0];
    return origSend.call(this, JSON.stringify(modified));
  } catch (_) {
    // Si parsing échoue, envoyer tel quel
    return origSend.call(this, data);
  }
};
```

### 3. Content Script (content.js)

#### Modifications Requises

**Suppression**:
- Toutes les références à l'envoi de questions au service worker pour traitement OpenAI
- La fonction `sendQuestionToBackend()` doit être modifiée ou supprimée

**Conservation**:
- Détection et parsing des questions via événements `kahootQuestionParsed`
- Logique de highlight des réponses
- Logique d'autoclick avec délais
- Gestion du status indicator

**Ajout**:
- Listeners pour les événements A2F (success/failure)
- Mise à jour du status indicator avec info A2F

```javascript
// NOUVEAU: Listeners pour événements A2F
window.addEventListener('kahootA2FBypassed', (event) => {
  const { token, timestamp } = event.detail;
  updateStatus('A2F Bypassed ✅', `Token valid`);
  
  // Notifier le popup
  try {
    chrome.runtime.sendMessage({ 
      action: 'updateBypassStatus', 
      status: 'success',
      message: 'A2F bypassed successfully'
    }).catch(() => {});
  } catch (_) {}
});

window.addEventListener('kahootA2FError', (event) => {
  const { error } = event.detail;
  updateStatus('A2F Failed ❌', error);
  showErrorToast(`A2F Bypass failed: ${error}`);
  
  // Notifier le popup
  try {
    chrome.runtime.sendMessage({ 
      action: 'updateBypassStatus', 
      status: 'error',
      message: error
    }).catch(() => {});
  } catch (_) {}
});

// MODIFICATION: Simplifier sendQuestionToBackend
// Plus besoin d'envoyer au service worker pour traitement IA
// Le service worker devient optionnel pour cette fonctionnalité
function sendQuestionToBackend(question) {
  // Cette fonction peut être simplifiée ou supprimée
  // car on ne traite plus les questions avec OpenAI
  
  // Option 1: Supprimer complètement si pas nécessaire
  // Option 2: Garder pour logging/debugging
  console.log('[kAIhoot] Question detected:', question.title);
  updateStatus('Question detected', question.title.slice(0, 50));
  
  // Ne plus envoyer au service worker pour traitement IA
  // Le highlight/autoclick se fait maintenant sans IA
}
```

### 4. Service Worker (autoresponder.js)

#### Transformation Majeure

Le service worker actuellement dépend entièrement de openai.js pour traiter les questions. Après retrait d'OpenAI, ses responsabilités sont drastiquement réduites.

**Avant**:
```javascript
import { answerQuestion, answerMultiSelect, ... } from './openai.js';
// Traitement IA des questions
```

**Après**:
```javascript
// Plus d'import openai.js
// Le service worker devient minimal ou optionnel
```

**Option 1: Service Worker Minimal**
```javascript
// Service worker simplifié pour gestion basique
const TAG = '[SW]';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'checkStatus') {
    sendResponse({ 
      status: 'running', 
      timestamp: new Date().toISOString() 
    });
  }
  
  if (request.action === 'updateBypassStatus') {
    // Relayer aux popups ouverts
    chrome.runtime.sendMessage({
      action: 'bypassStatusChanged',
      status: request.status,
      message: request.message
    }).catch(() => {});
    
    sendResponse({ success: true });
  }
  
  return true;
});

// Optionnel: Support du raccourci clavier Alt+K
chrome.commands?.onCommand?.addListener(async (command) => {
  if (command !== 'manual-answer') return;
  
  try {
    const [tab] = await chrome.tabs.query({ 
      active: true, 
      currentWindow: true 
    });
    if (!tab?.id) return;
    
    // Envoyer un événement au content script
    await chrome.tabs.sendMessage(tab.id, { 
      action: 'manualTrigger' 
    }).catch(() => {});
  } catch (err) {
    console.error(`${TAG} Shortcut error:`, err);
  }
});

console.log(TAG, 'Service worker ready (minimal mode)');
```

**Option 2: Supprimer complètement**
- Retirer le service worker du manifest
- Toute la logique reste dans content.js et injected.js
- Plus simple mais perd le support du raccourci clavier global

### 5. Manifest (manifest.json)

#### Modifications Requises

```json
{
  "name": "kAIhoot Custom",
  "version": "4.0.0",
  "description": "Kahoot extension with A2F bypass and custom nicknames. Not affiliated with Kahoot!",
  "icons": { 
    "16": "icons/icon16.png", 
    "48": "icons/icon48.png", 
    "128": "icons/icon128.png" 
  },
  "manifest_version": 3,
  "action": { 
    "default_popup": "pages/popup.html", 
    "default_title": "kAIhoot Custom v4.0.0" 
  },
  "commands": { 
    "manual-answer": { 
      "suggested_key": { "default": "Alt+K" }, 
      "description": "Manually trigger answer detection" 
    } 
  },
  "permissions": ["storage"],
  "content_scripts": [{
    "matches": ["*://*.kahoot.it/*"], 
    "js": ["scripts/content.js"], 
    "run_at": "document_start", 
    "all_frames": true 
  }],
  "web_accessible_resources": [{
    "resources": ["scripts/injected.js"], 
    "matches": ["*://*.kahoot.it/*"] 
  }],
  "background": { 
    "service_worker": "scripts/autoresponder.js"
  },
  "host_permissions": ["*://*.kahoot.it/*"],
  "content_security_policy": { 
    "extension_pages": "script-src 'self'; object-src 'self';" 
  }
}
```

**Changements clés**:
- ❌ Suppression: `"https://api.openai.com/*"` des host_permissions
- ✅ Conservation: storage, content_scripts, web_accessible_resources
- ✅ Mise à jour: version à 4.0.0 pour marquer changement majeur
- ✅ Mise à jour: description sans mention OpenAI

## Data Models

### 1. Chrome Storage Schema

#### Ancien Schéma (avec OpenAI)
```typescript
interface OldStorageSchema {
  // Options UI
  highlightOption: boolean;
  autoClickOption: boolean;
  silentMode: boolean;
  answerDelay: number; // 0-10 seconds
  
  // OpenAI (À SUPPRIMER)
  openaiApiKey?: string;
  openaiModel?: string;
}
```

#### Nouveau Schéma (sans OpenAI, avec Custom Nickname)
```typescript
interface NewStorageSchema {
  // Options UI (conservées)
  highlightOption: boolean;
  autoClickOption: boolean;
  silentMode: boolean;
  answerDelay: number; // 0-10 seconds
  
  // Nouvelles fonctionnalités
  customNickname?: string;  // 1-15 caractères
  a2fBypassEnabled: boolean; // Toggle A2F bypass (défaut: true)
  
  // Statut A2F (pour UI)
  lastBypassStatus?: {
    success: boolean;
    timestamp: number;
    message?: string;
  };
}
```

### 2. WebSocket Message Formats

#### Format des Messages Kahoot (existant)

**Question Message** (reçu):
```typescript
interface KahootQuestionMessage {
  id: string;
  channel: string;
  data: {
    type: 'quiz' | 'true_false' | 'multiple_select_quiz' | 'pin_it' | 'jumble' | 'slider' | 'open_ended';
    title: string;
    question: string;
    choices?: string[];
    questionIndex: number;
    image?: string;
    media?: {
      image?: string;
      url?: string;
    };
    // Pour slider
    range?: {
      min: number;
      max: number;
      step: number;
      unit?: string;
    };
  };
  clientId: string;
}
```

**Answer Message** (envoyé):
```typescript
interface KahootAnswerMessage {
  id: string;
  channel: '/service/controller';
  data: {
    gameid: string;
    type: 'message';
    host: 'kahoot.it';
    id: number; // dataId
    content: string; // JSON stringifié
  };
  clientId: string;
  ext: {};
}

// Content pour réponse quiz
interface QuizAnswerContent {
  type: 'quiz';
  choice: number; // 0-based index
  questionIndex: number;
}

// Content pour multi-select
interface MultiSelectAnswerContent {
  type: 'multiple_select_quiz';
  choice: number[]; // indices
  questionIndex: number;
}
```

#### Nouveaux Formats A2F

**Challenge Message** (reçu):
```typescript
interface KahootChallengeMessage {
  id: string;
  channel: string;
  data: {
    type: 'challenge';
    challenge: string; // Code encodé (base64 ou similaire)
    version: number;
    timestamp: number;
  };
  clientId?: string;
}
```

**Challenge Response** (envoyé):
```typescript
interface KahootChallengeResponse {
  id: string;
  channel: '/service/auth';
  data: {
    type: 'challenge_response';
    solution: string; // Solution encodée
    clientId: string;
  };
  ext: {};
}
```

**Session Token** (reçu après challenge success):
```typescript
interface KahootSessionToken {
  id: string;
  data: {
    type: 'session_established';
    token: string;
    expiresAt: number; // timestamp
    refreshToken?: string;
  };
}
```

#### Nouveaux Formats Join avec Nickname

**Join Message Original** (avant modification):
```typescript
interface OriginalJoinMessage {
  id: string;
  channel: '/service/controller';
  data: {
    type: 'join';
    gameid: string;
    host: 'kahoot.it';
    name: string; // Nom généré par Kahoot
  };
  clientId: string;
}
```

**Join Message Modifié** (après injection nickname):
```typescript
interface ModifiedJoinMessage {
  id: string;
  channel: '/service/controller';
  data: {
    type: 'join';
    gameid: string;
    host: 'kahoot.it';
    name: string; // MODIFIÉ: customNickname de l'utilisateur
  };
  clientId: string;
}
```

### 3. Event System (CustomEvents entre injected.js et content.js)

#### Événements Existants (à conserver)
```typescript
// Question parsed
interface KahootQuestionParsedEvent extends CustomEvent {
  detail: {
    title: string;
    choices: string[];
    type: string;
    questionIndex: number;
    imageUrl?: string;
  };
}

// Game reset
interface KahootGameResetEvent extends CustomEvent {
  detail: undefined;
}

// Auto-click events
interface AutoClickAnswerEvent extends CustomEvent {
  detail: number; // choice index
}

interface AutoClickMultiSelectEvent extends CustomEvent {
  detail: number[]; // choice indices
}
```

#### Nouveaux Événements A2F
```typescript
// A2F bypass success
interface KahootA2FBypassedEvent extends CustomEvent {
  detail: {
    token: string;
    timestamp: number;
  };
}

// A2F bypass error
interface KahootA2FErrorEvent extends CustomEvent {
  detail: {
    error: string;
    timestamp: number;
  };
}

// Nickname injection confirmation
interface KahootNicknameInjectedEvent extends CustomEvent {
  detail: {
    nickname: string;
    success: boolean;
  };
}
```

### 4. State Management

#### Content Script State (content.js)
```typescript
interface ContentScriptState {
  // Existant
  currentQuestion: Question | null;
  currentAnswer: string | null;
  lastSentHash: string | null;
  loadingEndsAt: number;
  submitNonce: number;
  
  cachedSettings: {
    highlightOption: boolean;
    autoClickOption: boolean;
    answerDelay: number;
    silentMode: boolean;
    // NOUVEAU
    customNickname?: string;
    a2fBypassEnabled: boolean;
  };
  
  // NOUVEAU
  a2fStatus: {
    bypassed: boolean;
    token?: string;
    lastAttempt?: number;
  };
}
```

#### Injected Script State (injected.js)
```typescript
interface InjectedScriptState {
  // Existant
  kahootWS: WebSocket | null;
  kahootClientId: string | null;
  kahootGameId: string | null;
  kahootQuestionIndex: number;
  kahootMessageId: number;
  kahootDataId: number;
  
  // NOUVEAU
  challengeHandler: KahootChallengeHandler;
  nicknameInjector: NicknameInjector;
  sessionToken: string | null;
  tokenExpiry: number | null;
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

After analyzing all acceptance criteria, I identified the following redundancies:

**OpenAI Removal Properties** (1.1-3.5, 8.1):
- Multiple criteria test absence of OpenAI in different files/locations
- Can be consolidated into comprehensive properties about OpenAI removal

**Nickname Injection Properties** (5.3, 6.2, 6.5, 7.2):
- All test that join messages are modified with custom nickname
- Should be combined into single property

**Manifest Permission Properties** (1.2, 8.1-8.5):
- Multiple criteria check specific manifest permissions
- Can be consolidated into properties about manifest configuration

**UI Element Absence Properties** (1.4, 2.1-2.4, 9.3):
- All check that OpenAI UI elements don't exist
- Should be combined

**Existing Functionality Properties** (11.1-11.6, 12.4):
- Multiple criteria verify existing features still work
- Can be grouped by feature type (highlight, autoclick, question parsing)

**Challenge-Response Properties** (4.2, 6.3):
- Both test A2F bypass mechanism
- Duplicate, should be one property

### Consolidated Properties


Based on the prework analysis and property reflection, here are the non-redundant correctness properties:

### Property 1: A2F Challenge Interception and Resolution

*For any* authentication challenge message received from Kahoot servers, the A2F bypass mechanism should detect the challenge and execute the challenge-response solution logic.

**Validates: Requirements 4.1, 4.2, 6.3**

### Property 2: Session Token Persistence

*For any* valid session token received after successful A2F bypass, the token should be stored in memory and reused for subsequent requests within the same session, avoiding repeated authentication.

**Validates: Requirements 4.3**

### Property 3: Token Refresh on Expiry

*For any* stored session token that has expired, the token refresh mechanism should automatically execute to obtain a new valid token.

**Validates: Requirements 4.4**

### Property 4: Bypass Failure Notification

*For any* A2F bypass attempt that fails, the extension should both log an error message to the console and display a user notification.

**Validates: Requirements 4.5, 10.1, 10.5**

### Property 5: Custom Nickname Persistence

*For any* valid custom nickname (1-15 characters, alphanumeric plus `-_` and spaces), when saved by the user, the nickname should be immediately persisted to chrome.storage.sync.

**Validates: Requirements 5.2, 5.7**

### Property 6: Nickname Injection in Join Messages

*For any* WebSocket join message being sent to Kahoot servers, if a custom nickname is configured in storage, the join message should be modified to include the custom nickname before transmission.

**Validates: Requirements 5.3, 6.2, 6.5, 7.2**

### Property 7: Nickname Validation Bounds

*For any* nickname string input, validation should reject strings with length < 1 or > 15 characters, and should reject strings containing characters outside the allowed set [a-zA-Z0-9 \-_].

**Validates: Requirements 5.5, 5.6**

### Property 8: Join Message Interception Timing

*For any* join message created by the Kahoot client code, the WebSocket layer should intercept the message before it is transmitted to Kahoot servers, allowing modification.

**Validates: Requirements 7.1**

### Property 9: Auth Message Token Injection

*For any* authentication message sent after a successful A2F bypass, the message should include the stored session token in the appropriate field.

**Validates: Requirements 7.3**

### Property 10: Question Parsing Compatibility

*For any* Kahoot question message of type quiz, true_false, multiple_select_quiz, pin_it, jumble, slider, or open_ended, the existing question parsing logic should successfully extract question title, choices (where applicable), and question type.

**Validates: Requirements 7.4, 11.5, 11.6**

### Property 11: Kahoot Protocol Message Round-Trip

*For any* valid Kahoot protocol message object, encoding the message to JSON then decoding back to an object should produce an equivalent structure (serialization round-trip property).

**Validates: Requirements 6.4**

### Property 12: Highlight Feature Preservation

*For any* parsed question with detected answer choices, if the highlightOption setting is enabled, the answer elements in the DOM should receive visual highlighting (border, shadow, animation).

**Validates: Requirements 11.1**

### Property 13: Autoclick Feature Preservation

*For any* parsed question with detected answer choices, if the autoClickOption setting is enabled, the answer element should be automatically clicked after the configured delay.

**Validates: Requirements 11.2, 11.3**

### Property 14: Silent Mode Toggle

*For any* extension UI element (status indicator, toasts, overlays), if silentMode setting is enabled, the element should not be created or displayed.

**Validates: Requirements 11.4**

### Property 15: Nickname Rejection Notification

*For any* response from Kahoot servers indicating nickname rejection, the extension should display a user notification explaining the rejection.

**Validates: Requirements 10.2**

### Property 16: WebSocket Disconnection Status Update

*For any* WebSocket close event, the extension should update the status indicator to reflect the disconnection and display reconnection information.

**Validates: Requirements 10.3**

### Property 17: Validation Error Display

*For any* custom nickname input that fails validation, the popup interface should display the specific validation error message (e.g., "too long", "invalid characters").

**Validates: Requirements 10.4**

## Error Handling

### Error Categories and Handling Strategies

#### 1. A2F Bypass Errors

**Challenge Detection Failure**
- **Cause**: Unrecognized challenge format from Kahoot servers
- **Handling**: 
  - Log detailed error with challenge payload to console
  - Display notification: "A2F challenge format not recognized"
  - Allow user to proceed with manual authentication
  - Store failed challenge data for debugging

**Challenge Solution Failure**
- **Cause**: Challenge solver logic fails to compute correct solution
- **Handling**:
  - Log error with challenge details
  - Display notification: "Failed to solve A2F challenge"
  - Retry once with exponential backoff
  - If retry fails, prompt user for manual authentication

**Token Storage Failure**
- **Cause**: chrome.storage API error
- **Handling**:
  - Log error to console
  - Display warning: "Session token not persisted"
  - Continue with in-memory token (session will require re-auth after extension reload)
  - Attempt storage again on next successful auth

**Token Refresh Failure**
- **Cause**: Refresh token expired or refresh endpoint unavailable
- **Handling**:
  - Clear stored tokens
  - Trigger new A2F bypass flow
  - Log error: "Token refresh failed, re-authenticating"

#### 2. Nickname Errors

**Validation Failure**
- **Cause**: User inputs invalid nickname (length, characters)
- **Handling**:
  - Display inline validation error in popup
  - Prevent save action until corrected
  - Highlight invalid characters if applicable
  - Do not persist invalid nickname

**Kahoot Rejection**
- **Cause**: Kahoot servers reject custom nickname (profanity filter, collision, etc.)
- **Handling**:
  - Parse rejection reason from server response
  - Display notification: "Nickname rejected: [reason]"
  - Prompt user to choose different nickname
  - Log rejection for debugging

**Injection Failure**
- **Cause**: Join message format changed, injection point not found
- **Handling**:
  - Log error: "Failed to inject nickname into join message"
  - Allow join to proceed with default Kahoot-generated name
  - Display notification: "Using default Kahoot nickname"
  - Flag for developer investigation

#### 3. WebSocket Errors

**Connection Loss**
- **Cause**: Network interruption, server disconnect
- **Handling**:
  - Display reconnection status indicator
  - Attempt automatic reconnection with exponential backoff
  - Maximum 5 retry attempts over 30 seconds
  - If all retries fail, display: "Connection lost, please reload"
  - Preserve session state during reconnection attempts

**Message Parsing Failure**
- **Cause**: Unexpected message format from Kahoot
- **Handling**:
  - Log raw message data to console
  - Continue processing other messages
  - Display warning if message appears critical
  - Graceful degradation: extension continues functioning

**Send Failure**
- **Cause**: WebSocket closed while attempting to send
- **Handling**:
  - Queue message for retry after reconnection
  - Display temporary notification: "Retrying..."
  - If WebSocket remains closed > 10s, display error

#### 4. Storage Errors

**Read Failure**
- **Cause**: chrome.storage API error, quota exceeded
- **Handling**:
  - Use default settings as fallback
  - Log error to console
  - Display warning: "Could not load settings, using defaults"
  - Attempt read again on next settings access

**Write Failure**
- **Cause**: chrome.storage quota exceeded, sync disabled
- **Handling**:
  - Display error: "Failed to save settings"
  - Provide diagnostic info: "Check sync status in Chrome settings"
  - Fall back to chrome.storage.local if sync unavailable
  - Log error with quota information

#### 5. DOM Errors

**Element Not Found**
- **Cause**: Kahoot UI changed, expected elements missing
- **Handling**:
  - Log specific selector that failed
  - Retry with alternative selectors (fallback list)
  - If all selectors fail, disable affected feature gracefully
  - Display notification: "[Feature] temporarily unavailable"

**React State Manipulation Failure**
- **Cause**: React internals changed, fiber traversal fails
- **Handling**:
  - Fall back to native DOM events
  - Log warning: "React manipulation failed, using DOM fallback"
  - Feature may have reduced effectiveness but continues working
  - No user notification (transparent fallback)

### Error Recovery Strategies

#### Automatic Recovery
- **Token Refresh**: Automatically re-authenticate on token expiry
- **WebSocket Reconnection**: Automatic reconnection with exponential backoff
- **Setting Defaults**: Fall back to default settings on storage read failure

#### User-Initiated Recovery
- **Nickname Change**: Prompt user to modify rejected nickname
- **Manual Auth**: Allow manual 2FA completion if bypass fails repeatedly
- **Extension Reload**: Suggest extension reload for persistent errors

#### Graceful Degradation
- **Partial Functionality**: If A2F bypass fails, extension continues with other features (highlight, autoclick)
- **Default Nicknames**: If custom nickname fails, use Kahoot default
- **Manual Operation**: All automated features can be disabled, extension remains functional for manual use

### Logging Strategy

**Console Logging Levels**:
- **Error**: Unexpected failures, requires investigation
- **Warn**: Degraded functionality, fallback activated
- **Info**: Normal operation events (bypass success, nickname injected)
- **Debug**: Detailed message flows, state transitions

**Structured Log Format**:
```javascript
console.log('[Component] Action: details', { data });
// Example:
console.error('[A2F] Challenge solve failed:', { challenge, error: err.message });
console.info('[Nickname] Injected:', { nickname, gameId });
```

**User-Facing Notifications**:
- Critical errors: Toast notification (persistent until dismissed)
- Warnings: Toast notification (auto-dismiss after 5s)
- Info: Status indicator update only
- Success: Brief toast (auto-dismiss after 2s)

## Testing Strategy

### Dual Testing Approach

The testing strategy employs both **unit tests** for specific scenarios and **property-based tests** for comprehensive input coverage.

#### Unit Tests
- **Purpose**: Verify specific examples, edge cases, and integration points
- **Focus Areas**:
  - Specific error conditions (e.g., invalid nickname length 0, length 16)
  - Integration between components (popup → storage → content script)
  - Edge cases (WebSocket disconnection during join, token expiry during game)
  - OpenAI removal verification (file absence, manifest permissions)

#### Property-Based Tests
- **Purpose**: Verify universal properties hold across all inputs
- **Configuration**: Minimum 100 iterations per test
- **Coverage**: Randomized inputs test behavior across entire input space
- **Focus Areas**:
  - Nickname validation (random strings of various lengths and character sets)
  - Message serialization round-trips (random valid Kahoot messages)
  - Challenge-response mechanisms (generated challenge formats)
  - Token persistence and reuse (random session durations and expirations)

### Testing Library Selection

**Property-Based Testing Framework**: 
- **JavaScript**: `fast-check` (https://github.com/dubzzz/fast-check)
- **Rationale**: Mature, actively maintained, excellent TypeScript support, integrates with Jest/Mocha

**Test Runner**:
- **Framework**: Jest
- **Rationale**: Built-in Chrome extension testing support, snapshot testing, good IDE integration

### Test Organization

```
tests/
├── unit/
│   ├── popup.test.js              # Popup UI and validation
│   ├── storage.test.js            # Chrome storage operations
│   ├── openai-removal.test.js    # Verify OpenAI completely removed
│   └── integration.test.js        # Component integration
├── property/
│   ├── a2f-bypass.property.test.js      # A2F properties
│   ├── nickname.property.test.js        # Nickname properties
│   ├── websocket.property.test.js       # WebSocket properties
│   └── preservation.property.test.js    # Existing features
└── e2e/
    └── kahoot-game.test.js       # Full game flow (manual)
```

### Property Test Examples

#### Property 1: A2F Challenge Interception and Resolution
```javascript
// Feature: kahoot-custom-bypass, Property 1: For any authentication challenge message received from Kahoot servers, the A2F bypass mechanism should detect the challenge and execute the challenge-response solution logic

import fc from 'fast-check';

describe('Property 1: A2F Challenge Interception', () => {
  test('Any challenge message triggers bypass logic', () => {
    fc.assert(
      fc.property(
        fc.record({
          id: fc.string(),
          data: fc.record({
            type: fc.constant('challenge'),
            challenge: fc.base64String(),
            version: fc.integer({ min: 1, max: 10 }),
            timestamp: fc.integer({ min: 0 })
          })
        }),
        (challengeMsg) => {
          const handler = new KahootChallengeHandler();
          const wasDetected = handler.isA2FChallenge(challengeMsg);
          
          expect(wasDetected).toBe(true);
          
          // Verify solve was attempted (spy on solveChallenge)
          const solveSpy = jest.spyOn(handler, 'solveChallenge');
          handler.handleMessage(challengeMsg);
          expect(solveSpy).toHaveBeenCalledWith(challengeMsg.data);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

#### Property 5: Custom Nickname Persistence
```javascript
// Feature: kahoot-custom-bypass, Property 5: For any valid custom nickname, when saved, the nickname should be immediately persisted to chrome.storage.sync

import fc from 'fast-check';

describe('Property 5: Nickname Persistence', () => {
  test('Valid nicknames persist to storage', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 15 })
          .filter(s => /^[a-zA-Z0-9\s\-_]+$/.test(s)),
        async (nickname) => {
          // Mock chrome.storage.sync
          const mockStorage = new Map();
          chrome.storage.sync.set = jest.fn((data) => {
            Object.entries(data).forEach(([k, v]) => mockStorage.set(k, v));
            return Promise.resolve();
          });
          chrome.storage.sync.get = jest.fn((keys) => {
            const result = {};
            keys.forEach(k => result[k] = mockStorage.get(k));
            return Promise.resolve(result);
          });
          
          // Save nickname
          await saveNickname(nickname);
          
          // Verify persistence
          const stored = await chrome.storage.sync.get(['customNickname']);
          expect(stored.customNickname).toBe(nickname);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

#### Property 7: Nickname Validation Bounds
```javascript
// Feature: kahoot-custom-bypass, Property 7: For any nickname string input, validation should reject strings with length < 1 or > 15 characters

import fc from 'fast-check';

describe('Property 7: Nickname Validation', () => {
  test('Rejects nicknames outside length bounds', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string({ maxLength: 0 }),           // Too short
          fc.string({ minLength: 16, maxLength: 100 }) // Too long
        ),
        (invalidNickname) => {
          const result = validateNickname(invalidNickname);
          expect(result.valid).toBe(false);
          expect(result.error).toMatch(/length|long|short|empty/i);
        }
      ),
      { numRuns: 100 }
    );
  });
  
  test('Rejects nicknames with invalid characters', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 15 })
          .filter(s => !/^[a-zA-Z0-9\s\-_]+$/.test(s)), // Invalid chars
        (invalidNickname) => {
          const result = validateNickname(invalidNickname);
          expect(result.valid).toBe(false);
          expect(result.error).toMatch(/character|invalid|allowed/i);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

#### Property 11: Kahoot Protocol Message Round-Trip
```javascript
// Feature: kahoot-custom-bypass, Property 11: For any valid Kahoot protocol message object, encoding then decoding should produce equivalent structure

import fc from 'fast-check';

describe('Property 11: Message Serialization Round-Trip', () => {
  // Arbitrary generator for Kahoot messages
  const kahootMessageArb = fc.record({
    id: fc.string(),
    channel: fc.constantFrom('/service/controller', '/service/auth'),
    data: fc.record({
      type: fc.constantFrom('quiz', 'join', 'challenge'),
      gameid: fc.option(fc.string(), { nil: undefined }),
      choice: fc.option(fc.integer({ min: 0, max: 3 }), { nil: undefined }),
      name: fc.option(fc.string(), { nil: undefined })
    }),
    clientId: fc.option(fc.string(), { nil: undefined })
  });
  
  test('Encode then decode preserves message structure', () => {
    fc.assert(
      fc.property(
        kahootMessageArb,
        (message) => {
          const encoded = JSON.stringify(message);
          const decoded = JSON.parse(encoded);
          
          expect(decoded).toEqual(message);
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

### Unit Test Examples

#### OpenAI Removal Verification
```javascript
describe('OpenAI Removal', () => {
  test('openai.js file does not exist', () => {
    const fs = require('fs');
    const path = require('path');
    const openaiPath = path.join(__dirname, '../scripts/openai.js');
    expect(fs.existsSync(openaiPath)).toBe(false);
  });
  
  test('manifest.json does not reference api.openai.com', () => {
    const manifest = require('../manifest.json');
    const hostPerms = manifest.host_permissions || [];
    const hasOpenAI = hostPerms.some(perm => perm.includes('openai.com'));
    expect(hasOpenAI).toBe(false);
  });
  
  test('autoresponder.js does not import openai functions', async () => {
    const fs = require('fs');
    const content = fs.readFileSync('./scripts/autoresponder.js', 'utf-8');
    expect(content).not.toMatch(/from\s+['"]\.\/openai\.js['"]/);
    expect(content).not.toMatch(/require\(['"]\.\/openai\.js['"]\)/);
  });
  
  test('popup.html does not contain OpenAI UI elements', () => {
    const fs = require('fs');
    const html = fs.readFileSync('./pages/popup.html', 'utf-8');
    expect(html).not.toMatch(/openaiApiKey/);
    expect(html).not.toMatch(/openaiModel/);
    expect(html).not.toMatch(/toggleOpenAI/);
  });
});
```

#### Nickname Validation Edge Cases
```javascript
describe('Nickname Validation Edge Cases', () => {
  test('Empty string rejected', () => {
    const result = validateNickname('');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/empty/i);
  });
  
  test('16 characters rejected', () => {
    const result = validateNickname('1234567890123456');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/long/i);
  });
  
  test('15 characters accepted', () => {
    const result = validateNickname('123456789012345');
    expect(result.valid).toBe(true);
  });
  
  test('Special characters rejected', () => {
    const result = validateNickname('test@user');
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/character/i);
  });
  
  test('Allowed characters accepted', () => {
    const result = validateNickname('Test_User-123');
    expect(result.valid).toBe(true);
  });
});
```

#### A2F Challenge Edge Cases
```javascript
describe('A2F Challenge Edge Cases', () => {
  test('Malformed challenge returns null solution', () => {
    const solver = new ChallengeSolver();
    const result = solver.solve({ challenge: 'invalid-base64!@#' });
    expect(result).toBeNull();
  });
  
  test('Empty challenge data handled gracefully', () => {
    const handler = new KahootChallengeHandler();
    expect(() => {
      handler.solveChallenge({});
    }).not.toThrow();
  });
  
  test('Token expiry triggers refresh', async () => {
    const handler = new KahootChallengeHandler();
    const expiredToken = { value: 'abc123', expiresAt: Date.now() - 1000 };
    handler.storeSessionToken(expiredToken);
    
    const refreshSpy = jest.spyOn(handler, 'refreshToken');
    await handler.ensureValidToken();
    expect(refreshSpy).toHaveBeenCalled();
  });
});
```

### Integration Tests

#### Popup to Storage to Content Script Flow
```javascript
describe('Nickname Integration Flow', () => {
  test('User saves nickname in popup, content script receives it', async () => {
    // Setup
    const nickname = 'TestPlayer';
    const mockTab = { id: 1 };
    
    // User enters and saves nickname
    document.getElementById('customNickname').value = nickname;
    await saveNickname();
    
    // Verify storage
    const stored = await chrome.storage.sync.get(['customNickname']);
    expect(stored.customNickname).toBe(nickname);
    
    // Simulate content script loading nickname
    const injector = new NicknameInjector();
    await injector.loadNickname();
    expect(injector.customNickname).toBe(nickname);
    
    // Simulate join message
    const joinMsg = {
      type: 'join',
      data: { gameid: 'test123', name: 'RandomName' }
    };
    const modified = injector.injectNickname(joinMsg);
    expect(modified.data.name).toBe(nickname);
  });
});
```

### End-to-End Testing (Manual)

Due to the nature of the extension (requires live Kahoot games), full E2E tests are manual:

1. **Test Case**: Join game with custom nickname
   - Start Kahoot game
   - Set custom nickname in extension
   - Join game
   - **Expected**: Player appears with custom nickname

2. **Test Case**: A2F bypass
   - Enable Kahoot 2FA on account
   - Join game
   - **Expected**: No 2FA prompt, automatic bypass, game join succeeds

3. **Test Case**: Existing features preserved
   - Join game with questions
   - Enable highlight and autoclick
   - **Expected**: Answers highlighted and auto-clicked as before

4. **Test Case**: Error handling
   - Set invalid nickname (17 characters)
   - Try to save
   - **Expected**: Validation error displayed

### Test Coverage Goals

- **Unit Tests**: 85% code coverage minimum
- **Property Tests**: All 17 properties implemented with 100+ iterations each
- **Integration Tests**: All component boundaries covered
- **E2E**: Core user flows manually verified
- **OpenAI Removal**: 100% verification (no OpenAI code/config remains)

### CI/CD Integration

```yaml
# .github/workflows/test.yml
name: Test Extension

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - uses: actions/setup-node@v2
        with:
          node-version: '18'
      - run: npm install
      - run: npm run test:unit
      - run: npm run test:property
      - run: npm run test:coverage
      - name: Check OpenAI removal
        run: |
          ! grep -r "openai" --include="*.js" ./scripts || exit 1
          ! grep -r "api.openai.com" manifest.json || exit 1
```

### Property Test Tag Format

All property tests MUST include a comment tag referencing the design document:

```javascript
// Feature: kahoot-custom-bypass, Property X: [property statement]
test('property description', () => { ... });
```

This enables traceability between requirements, design properties, and test implementation.
