# Requirements Document

## Introduction

Ce document définit les exigences pour la transformation de l'extension Chrome kAIhoot. L'objectif est de retirer complètement la fonctionnalité d'intelligence artificielle OpenAI et de la remplacer par des fonctionnalités inspirées de la bibliothèque libkahoot (https://github.com/OwenCochell/libkahoot) permettant de contourner l'authentification à deux facteurs (A2F) de Kahoot et d'utiliser des pseudonymes personnalisés lors de la connexion aux parties.

## Glossary

- **Extension**: L'extension Chrome kAIhoot située dans le répertoire kAIhoot_tmp
- **OpenAI_Module**: Le fichier openai.js et toutes les dépendances associées à l'intelligence artificielle
- **A2F_Bypass**: Mécanisme permettant de contourner l'authentification à deux facteurs de Kahoot
- **Custom_Name_Generator**: Système permettant d'utiliser un pseudonyme personnalisé au lieu du générateur de noms aléatoires de Kahoot
- **LibKahoot_Logic**: Logique et fonctionnalités inspirées du projet GitHub libkahoot
- **Manifest**: Le fichier manifest.json définissant la configuration de l'extension
- **Service_Worker**: Le fichier autoresponder.js qui sert de service worker en arrière-plan
- **Content_Script**: Le fichier content.js qui s'exécute dans le contexte de la page Kahoot
- **Injected_Script**: Le fichier injected.js qui s'exécute dans le contexte de la page web
- **Popup_Interface**: L'interface utilisateur définie par popup.html et popup.js
- **WebSocket_Layer**: La couche d'interception WebSocket pour communiquer avec les serveurs Kahoot

## Requirements

### Requirement 1: Retrait Complet de la Fonctionnalité OpenAI

**User Story:** En tant que développeur, je veux retirer complètement la fonctionnalité OpenAI de l'extension, afin d'éliminer toute dépendance à l'intelligence artificielle et simplifier le code.

#### Acceptance Criteria

1. THE Extension SHALL NOT contain the openai.js file
2. THE Manifest SHALL NOT reference OpenAI API permissions or host_permissions for api.openai.com
3. THE Service_Worker SHALL NOT import or call any OpenAI functions
4. THE Popup_Interface SHALL NOT display API key input fields or OpenAI configuration options
5. WHEN the extension is loaded, THE Extension SHALL NOT attempt to communicate with OpenAI endpoints

### Requirement 2: Suppression des Dépendances IA dans l'Interface

**User Story:** En tant qu'utilisateur, je veux que l'interface utilisateur ne contienne plus d'éléments liés à l'IA, afin d'avoir une interface épurée et cohérente avec les nouvelles fonctionnalités.

#### Acceptance Criteria

1. THE Popup_Interface SHALL NOT display the OpenAI section toggle
2. THE Popup_Interface SHALL NOT display API key input fields
3. THE Popup_Interface SHALL NOT display model selection dropdowns
4. THE Popup_Interface SHALL NOT display API status indicators
5. THE Extension SHALL remove all OpenAI-related storage sync keys from chrome.storage

### Requirement 3: Nettoyage du Service Worker

**User Story:** En tant que développeur, je veux que le service worker soit nettoyé de toute logique IA, afin de maintenir un code propre et maintenable.

#### Acceptance Criteria

1. THE Service_Worker SHALL NOT import functions from openai.js
2. THE Service_Worker SHALL NOT call answerQuestion, answerMultiSelect, answerPinQuestion, answerJumbleQuestion, answerSliderQuestion, or answerOpenEndedQuestion
3. THE Service_Worker SHALL NOT validate OpenAI API keys
4. THE Service_Worker SHALL NOT send messages about OpenAI errors
5. THE Service_Worker SHALL remove all model migration logic

### Requirement 4: Implémentation du Contournement A2F

**User Story:** En tant qu'utilisateur, je veux contourner l'authentification à deux facteurs de Kahoot, afin de pouvoir rejoindre des parties sans passer par le processus A2F.

#### Acceptance Criteria

1. THE A2F_Bypass SHALL intercept authentication challenges from Kahoot servers
2. WHEN an A2F challenge is detected, THE A2F_Bypass SHALL apply bypass techniques inspired by libkahoot
3. THE Extension SHALL maintain session tokens to avoid repeated authentication prompts
4. THE A2F_Bypass SHALL handle token refresh mechanisms
5. IF the bypass fails, THEN THE Extension SHALL log an error message and notify the user


### Requirement 5: Implémentation du Générateur de Pseudonymes Personnalisés

**User Story:** En tant qu'utilisateur, je veux pouvoir spécifier mon propre pseudonyme lors de la connexion à une partie Kahoot, afin de ne pas être limité aux noms générés aléatoirement par Kahoot.

#### Acceptance Criteria

1. THE Popup_Interface SHALL display an input field for custom nickname entry
2. THE Extension SHALL store the custom nickname in chrome.storage.sync
3. WHEN joining a Kahoot game, THE Custom_Name_Generator SHALL use the stored custom nickname
4. IF no custom nickname is configured, THEN THE Extension SHALL use a default nickname pattern
5. THE Extension SHALL validate that nicknames meet Kahoot's length and character requirements
6. THE Custom_Name_Generator SHALL allow nicknames between 1 and 15 characters
7. WHEN a user updates their custom nickname, THE Extension SHALL persist the change immediately

### Requirement 6: Intégration de la Logique LibKahoot

**User Story:** En tant que développeur, je veux intégrer la logique de libkahoot dans l'extension, afin de bénéficier des fonctionnalités éprouvées de contournement et de personnalisation.

#### Acceptance Criteria

1. THE Extension SHALL implement WebSocket message manipulation techniques from libkahoot
2. THE LibKahoot_Logic SHALL handle game join requests with custom parameters
3. THE Extension SHALL implement challenge-response mechanisms for authentication bypass
4. THE LibKahoot_Logic SHALL encode and decode Kahoot protocol messages
5. THE WebSocket_Layer SHALL intercept and modify outgoing join messages to include custom nicknames

### Requirement 7: Mise à Jour de la Couche WebSocket

**User Story:** En tant que développeur, je veux que la couche WebSocket soit adaptée pour supporter les nouvelles fonctionnalités, afin d'assurer une communication correcte avec les serveurs Kahoot.

#### Acceptance Criteria

1. THE WebSocket_Layer SHALL intercept join messages before they are sent to Kahoot servers
2. WHEN a join message is detected, THE WebSocket_Layer SHALL inject the custom nickname
3. THE WebSocket_Layer SHALL apply A2F bypass tokens to authentication messages
4. THE WebSocket_Layer SHALL maintain compatibility with existing question interception logic
5. THE Injected_Script SHALL expose functions for nickname injection accessible by Content_Script

### Requirement 8: Suppression des Permissions OpenAI

**User Story:** En tant que développeur, je veux supprimer les permissions liées à OpenAI du manifest, afin de respecter le principe de moindre privilège et d'améliorer la sécurité.

#### Acceptance Criteria

1. THE Manifest SHALL NOT contain host_permissions for https://api.openai.com/*
2. THE Manifest SHALL retain only permissions necessary for Kahoot interaction
3. THE Manifest SHALL keep storage permissions for nickname persistence
4. THE Manifest SHALL keep content_scripts permissions for *://*.kahoot.it/*
5. THE Manifest SHALL keep web_accessible_resources for injected.js

### Requirement 9: Refonte de l'Interface Popup

**User Story:** En tant qu'utilisateur, je veux une interface popup simplifiée et focalisée sur les nouvelles fonctionnalités, afin d'avoir une expérience utilisateur claire et intuitive.

#### Acceptance Criteria

1. THE Popup_Interface SHALL display a nickname configuration section
2. THE Popup_Interface SHALL display A2F bypass status indicator
3. THE Popup_Interface SHALL remove all OpenAI-related UI elements
4. THE Popup_Interface SHALL maintain the highlight and autoclick options
5. THE Popup_Interface SHALL display current game status and connection information
6. THE Popup_Interface SHALL show the custom nickname that will be used for the next game

### Requirement 10: Gestion des Erreurs et Notifications

**User Story:** En tant qu'utilisateur, je veux être informé des erreurs et du statut des nouvelles fonctionnalités, afin de comprendre ce qui se passe lors de l'utilisation de l'extension.

#### Acceptance Criteria

1. WHEN A2F bypass fails, THE Extension SHALL display an error notification
2. WHEN a custom nickname is rejected by Kahoot, THE Extension SHALL notify the user
3. WHEN WebSocket connection is lost, THE Extension SHALL display a reconnection status
4. IF nickname validation fails, THEN THE Popup_Interface SHALL display validation errors
5. THE Extension SHALL log all bypass attempts and their results to the browser console for debugging

### Requirement 11: Conservation des Fonctionnalités de Base

**User Story:** En tant qu'utilisateur, je veux que les fonctionnalités de base de l'extension (highlight, autoclick, delays) soient conservées, afin de maintenir l'utilité de l'extension pour l'interaction avec les questions Kahoot.

#### Acceptance Criteria

1. THE Extension SHALL maintain the highlightOption setting and functionality
2. THE Extension SHALL maintain the autoClickOption setting and functionality
3. THE Extension SHALL maintain the answerDelay slider and functionality
4. THE Extension SHALL maintain the silentMode option
5. THE Content_Script SHALL continue to intercept and parse Kahoot questions
6. THE WebSocket_Layer SHALL continue to detect quiz, true_false, multiple_select_quiz, pin_it, jumble, slider, and open_ended question types

### Requirement 12: Tests et Validation

**User Story:** En tant que développeur, je veux pouvoir valider que les nouvelles fonctionnalités fonctionnent correctement, afin d'assurer la qualité et la fiabilité de l'extension.

#### Acceptance Criteria

1. THE Extension SHALL successfully join Kahoot games with custom nicknames
2. THE A2F_Bypass SHALL successfully authenticate without requiring manual 2FA completion
3. THE Extension SHALL maintain WebSocket connectivity throughout an entire game session
4. THE Extension SHALL correctly intercept and display questions as before
5. WHEN the extension is loaded in Chrome, THE Extension SHALL NOT produce console errors related to missing OpenAI dependencies