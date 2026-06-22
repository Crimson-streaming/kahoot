# Plan d'Implémentation: kahoot-custom-bypass

## Vue d'Ensemble

Ce plan transforme l'extension kAIhoot en retirant complètement la fonctionnalité OpenAI et en implémentant des capacités de contournement A2F et de personnalisation des pseudonymes, inspirées de libkahoot. L'implémentation sera réalisée en JavaScript pour Chrome Extensions (Manifest V3).

## Tâches

- [ ] 1. Retirer complètement le module OpenAI
  - [ ] 1.1 Supprimer le fichier scripts/openai.js
    - Supprimer physiquement le fichier
    - _Exigences: 1.1_
  
  - [ ] 1.2 Nettoyer le service worker (autoresponder.js)
    - Retirer tous les imports de openai.js
    - Supprimer les fonctions answerQuestion, answerMultiSelect, answerPinQuestion, answerJumbleQuestion, answerSliderQuestion, answerOpenEndedQuestion
    - Supprimer la logique de validation des clés API
    - Retirer la fonction migrateModel et toute logique de migration
    - Simplifier le service worker pour gérer uniquement les messages de statut
    - _Exigences: 3.1, 3.2, 3.3, 3.4, 3.5_
  
  - [ ] 1.3 Mettre à jour le manifest.json
    - Retirer "https://api.openai.com/*" de host_permissions
    - Mettre à jour la version à 4.0.0
    - Mettre à jour la description sans mention d'OpenAI
    - Conserver storage, content_scripts, web_accessible_resources
    - _Exigences: 1.2, 8.1, 8.2, 8.3, 8.4, 8.5_
  
  - [ ]* 1.4 Écrire tests unitaires pour vérifier le retrait OpenAI
    - Tester que openai.js n'existe pas
    - Tester que manifest.json ne référence pas api.openai.com
    - Tester que autoresponder.js n'importe pas openai.js
    - Tester que popup.html ne contient pas d'éléments UI OpenAI
    - _Exigences: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4_

- [ ] 2. Refondre l'interface popup
  - [ ] 2.1 Nettoyer popup.html
    - Supprimer la section OpenAI complète (toggle, API key, model selector, status)
    - Ajouter la section "Custom Nickname" avec champ input (maxlength=15)
    - Ajouter bouton "Save Nickname" et zone de statut
    - Ajouter la section "A2F Bypass Status" avec indicateur visuel
    - Conserver les sections highlight, autoclick, answerDelay, silentMode
    - _Exigences: 2.1, 2.2, 2.3, 2.4, 9.1, 9.2, 9.3, 9.4, 9.6_
  
  - [ ] 2.2 Implémenter la validation de pseudonyme dans popup.js
    - Créer validateNickname() qui vérifie longueur (1-15) et caractères ([a-zA-Z0-9 \-_])
    - Retourner {valid: boolean, error?: string}
    - _Exigences: 5.5, 5.6_
  
  - [ ] 2.3 Implémenter la sauvegarde de pseudonyme dans popup.js
    - Créer saveNickname() qui valide puis persiste dans chrome.storage.sync
    - Afficher messages de succès/erreur
    - _Exigences: 5.2, 5.7_
  
  - [ ] 2.4 Implémenter l'affichage du statut A2F dans popup.js
    - Créer updateBypassStatus(status, message) pour mettre à jour l'indicateur
    - Écouter les messages 'bypassStatusChanged' du content script
    - Afficher le pseudonyme actuel qui sera utilisé
    - _Exigences: 9.2, 9.5, 9.6_
  
  - [ ] 2.5 Nettoyer popup.js des fonctions OpenAI
    - Supprimer updateApiStatus()
    - Supprimer la logique du toggle OpenAI
    - Supprimer sauvegarde/chargement des clés API
    - Retirer la migration des modèles deprecated
    - _Exigences: 2.5, 3.5_
  
  - [ ]* 2.6 Écrire tests unitaires pour validation de pseudonyme
    - Tester cas limites: "", longueur 16, longueur 15
    - Tester caractères invalides: "@", "!", etc.
    - Tester caractères valides: lettres, chiffres, -, _, espaces
    - _Exigences: 5.5, 5.6_
  
  - [ ]* 2.7 Écrire test de propriété pour la persistance de pseudonyme
    - **Propriété 5: Persistance des pseudonymes personnalisés**
    - **Valide: Exigences 5.2, 5.7**
    - Générer pseudonymes aléatoires valides (1-15 chars)
    - Vérifier que chaque pseudonyme valide est persisté dans storage
    - _Exigences: 5.2, 5.7_
  
  - [ ]* 2.8 Écrire test de propriété pour validation des limites
    - **Propriété 7: Limites de validation de pseudonyme**
    - **Valide: Exigences 5.5, 5.6**
    - Générer chaînes invalides (longueur < 1, > 15, caractères interdits)
    - Vérifier que toutes sont rejetées avec message d'erreur approprié
    - _Exigences: 5.5, 5.6_

- [ ] 3. Checkpoint - Vérifier l'interface et les tests de validation
  - S'assurer que tous les tests passent, demander confirmation à l'utilisateur si des questions se présentent.

- [ ] 4. Implémenter le solveur de challenge A2F dans injected.js
  - [ ] 4.1 Créer la classe ChallengeSolver
    - Implémenter decodeChallenge(challenge) pour décoder base64
    - Implémenter executeChallenge(decoded) pour exécuter le calcul
    - Implémenter safeExecute(code) avec opérations limitées (+, -, *, /, %)
    - Implémenter encodeResponse(result) pour encoder en base64
    - _Exigences: 4.2, 6.3_
  
  - [ ] 4.2 Créer la classe KahootChallengeHandler
    - Implémenter isA2FChallenge(message) pour détecter les challenges
    - Implémenter solveChallenge(challengeData) utilisant ChallengeSolver
    - Implémenter storeSessionToken(token) pour sauvegarder les tokens
    - Émettre l'événement 'kahootA2FBypassed' avec token et timestamp
    - _Exigences: 4.1, 4.2, 4.3_
  
  - [ ] 4.3 Implémenter la gestion des tokens de session
    - Stocker sessionToken en mémoire dans KahootChallengeHandler
    - Vérifier l'expiration des tokens avant utilisation
    - Implémenter refreshToken() pour renouveler les tokens expirés
    - _Exigences: 4.3, 4.4_
  
  - [ ]* 4.4 Écrire test de propriété pour l'interception des challenges
    - **Propriété 1: Interception et résolution des challenges A2F**
    - **Valide: Exigences 4.1, 4.2, 6.3**
    - Générer messages de challenge aléatoires (id, type, challenge base64, version)
    - Vérifier que tous sont détectés et que solveChallenge est appelé
    - _Exigences: 4.1, 4.2, 6.3_
  
  - [ ]* 4.5 Écrire test de propriété pour la persistance des tokens
    - **Propriété 2: Persistance des tokens de session**
    - **Valide: Exigences 4.3**
    - Générer tokens aléatoires valides après bypass réussi
    - Vérifier que chaque token est stocké et réutilisé
    - _Exigences: 4.3_
  
  - [ ]* 4.6 Écrire test de propriété pour le rafraîchissement des tokens
    - **Propriété 3: Rafraîchissement des tokens expirés**
    - **Valide: Exigences 4.4**
    - Générer tokens avec timestamps d'expiration variés
    - Vérifier que tokens expirés déclenchent automatiquement refresh
    - _Exigences: 4.4_

- [ ] 5. Implémenter l'injection de pseudonyme dans injected.js
  - [ ] 5.1 Créer la classe NicknameInjector
    - Implémenter loadNickname() pour charger depuis chrome.storage.sync
    - Implémenter isJoinMessage(message) pour détecter messages de join
    - Implémenter injectNickname(message) pour modifier le champ name
    - Logger l'injection réussie dans la console
    - _Exigences: 5.3, 6.2, 6.5, 7.2_
  
  - [ ] 5.2 Intégrer NicknameInjector dans le hook WebSocket send
    - Instancier NicknameInjector au chargement
    - Intercepter tous les messages sortants dans ws.send override
    - Appliquer injectNickname() sur les messages de join détectés
    - Envoyer le message modifié au serveur Kahoot
    - _Exigences: 7.1, 7.2_
  
  - [ ]* 5.3 Écrire test de propriété pour l'injection de pseudonyme
    - **Propriété 6: Injection de pseudonyme dans les messages de join**
    - **Valide: Exigences 5.3, 6.2, 6.5, 7.2**
    - Générer messages de join avec gameid et name aléatoires
    - Vérifier que si customNickname configuré, le champ name est modifié
    - _Exigences: 5.3, 6.2, 6.5, 7.2_
  
  - [ ]* 5.4 Écrire test de propriété pour le timing d'interception
    - **Propriété 8: Timing d'interception des messages de join**
    - **Valide: Exigences 7.1**
    - Vérifier que tous les messages de join sont interceptés avant transmission
    - _Exigences: 7.1_

- [ ] 6. Intégrer le challenge handler dans le hook WebSocket de injected.js
  - [ ] 6.1 Ajouter la détection de challenges dans le listener 'message'
    - Instancier KahootChallengeHandler au chargement
    - Dans le listener message, appeler isA2FChallenge pour chaque item
    - Si challenge détecté, appeler solveChallenge(item.data)
    - Envoyer la solution via WebSocket avec type 'challenge_response'
    - Logger succès/échec dans la console
    - _Exigences: 4.1, 4.2_
  
  - [ ] 6.2 Implémenter la gestion des erreurs de challenge
    - Catch les erreurs de solveChallenge
    - Émettre événement 'kahootA2FError' avec détails de l'erreur
    - Logger l'erreur dans la console
    - _Exigences: 4.5_
  
  - [ ] 6.3 Ajouter l'injection de tokens dans les messages d'authentification
    - Détecter les messages d'authentification sortants
    - Injecter sessionToken s'il existe
    - _Exigences: 7.3_
  
  - [ ]* 6.4 Écrire test de propriété pour la notification d'échec de bypass
    - **Propriété 4: Notification d'échec de bypass**
    - **Valide: Exigences 4.5, 10.1, 10.5**
    - Simuler échecs de bypass avec diverses causes
    - Vérifier que chaque échec génère log console + notification utilisateur
    - _Exigences: 4.5, 10.1, 10.5_
  
  - [ ]* 6.5 Écrire test de propriété pour l'injection de tokens
    - **Propriété 9: Injection de tokens dans messages d'authentification**
    - **Valide: Exigences 7.3**
    - Générer messages d'auth après bypass réussi
    - Vérifier que chaque message contient le sessionToken
    - _Exigences: 7.3_

- [ ] 7. Mettre à jour content.js pour gérer les événements A2F
  - [ ] 7.1 Ajouter listeners pour événements A2F
    - Écouter 'kahootA2FBypassed' et mettre à jour le status indicator
    - Écouter 'kahootA2FError' et afficher toast d'erreur
    - Envoyer messages au popup via chrome.runtime.sendMessage
    - _Exigences: 10.1, 10.5_
  
  - [ ] 7.2 Simplifier ou supprimer sendQuestionToBackend()
    - Retirer l'envoi de questions au service worker pour traitement IA
    - Garder logging/debugging si nécessaire
    - Le highlight/autoclick fonctionne maintenant sans IA
    - _Exigences: 3.2_
  
  - [ ] 7.3 Ajouter gestion des notifications d'erreur
    - Implémenter affichage pour échec A2F (Exigence 10.1)
    - Implémenter affichage pour rejet de pseudonyme (Exigence 10.2)
    - Implémenter affichage pour perte de connexion WebSocket (Exigence 10.3)
    - Implémenter affichage pour erreurs de validation (Exigence 10.4)
    - _Exigences: 10.1, 10.2, 10.3, 10.4_

- [ ] 8. Checkpoint - Vérifier l'intégration WebSocket et A2F
  - S'assurer que tous les tests passent, demander confirmation à l'utilisateur si des questions se présentent.

- [ ] 9. Conserver les fonctionnalités de base existantes
  - [ ] 9.1 Vérifier que highlightOption fonctionne toujours
    - Tester que les réponses sont toujours surlignées quand l'option est activée
    - _Exigences: 11.1_
  
  - [ ] 9.2 Vérifier que autoClickOption fonctionne toujours
    - Tester que les réponses sont auto-cliquées avec le délai configuré
    - _Exigences: 11.2, 11.3_
  
  - [ ] 9.3 Vérifier que silentMode fonctionne toujours
    - Tester que les indicateurs UI ne s'affichent pas en mode silencieux
    - _Exigences: 11.4_
  
  - [ ] 9.4 Vérifier l'interception des questions
    - Tester que content.js détecte toujours les événements 'kahootQuestionParsed'
    - Vérifier tous les types: quiz, true_false, multiple_select_quiz, pin_it, jumble, slider, open_ended
    - _Exigences: 11.5, 11.6_
  
  - [ ]* 9.5 Écrire test de propriété pour la compatibilité du parsing de questions
    - **Propriété 10: Compatibilité du parsing de questions**
    - **Valide: Exigences 7.4, 11.5, 11.6**
    - Générer messages de questions aléatoires de tous types supportés
    - Vérifier que le parsing extrait correctement titre, choix, type
    - _Exigences: 7.4, 11.5, 11.6_
  
  - [ ]* 9.6 Écrire test de propriété pour la préservation du highlight
    - **Propriété 12: Préservation de la fonctionnalité highlight**
    - **Valide: Exigences 11.1**
    - Vérifier que questions parsées avec highlightOption=true appliquent le highlight
    - _Exigences: 11.1_
  
  - [ ]* 9.7 Écrire test de propriété pour la préservation de l'autoclick
    - **Propriété 13: Préservation de la fonctionnalité autoclick**
    - **Valide: Exigences 11.2, 11.3**
    - Vérifier que autoClickOption=true déclenche click après answerDelay
    - _Exigences: 11.2, 11.3_
  
  - [ ]* 9.8 Écrire test de propriété pour le mode silencieux
    - **Propriété 14: Toggle du mode silencieux**
    - **Valide: Exigences 11.4**
    - Vérifier que silentMode=true supprime tous les éléments UI
    - _Exigences: 11.4_

- [ ] 10. Implémenter les tests de sérialisation de messages
  - [ ]* 10.1 Écrire test de propriété pour le round-trip des messages
    - **Propriété 11: Round-trip de sérialisation des messages Kahoot**
    - **Valide: Exigences 6.4**
    - Générer messages Kahoot aléatoires (quiz, join, challenge)
    - Vérifier que JSON.stringify puis JSON.parse préserve la structure
    - _Exigences: 6.4_

- [ ] 11. Implémenter les tests de notifications d'erreur
  - [ ]* 11.1 Écrire test de propriété pour le rejet de pseudonyme
    - **Propriété 15: Notification de rejet de pseudonyme**
    - **Valide: Exigences 10.2**
    - Simuler réponses de rejet du serveur Kahoot
    - Vérifier que chaque rejet affiche notification utilisateur
    - _Exigences: 10.2_
  
  - [ ]* 11.2 Écrire test de propriété pour déconnexion WebSocket
    - **Propriété 16: Mise à jour du statut lors de déconnexion**
    - **Valide: Exigences 10.3**
    - Simuler événements close de WebSocket
    - Vérifier que status indicator reflète déconnexion et info reconnexion
    - _Exigences: 10.3_
  
  - [ ]* 11.3 Écrire test de propriété pour erreurs de validation
    - **Propriété 17: Affichage des erreurs de validation**
    - **Valide: Exigences 10.4**
    - Générer inputs invalides variés
    - Vérifier que popup affiche message d'erreur spécifique
    - _Exigences: 10.4_

- [ ] 12. Configuration du framework de test
  - [ ] 12.1 Installer les dépendances de test
    - Installer fast-check pour les tests de propriété
    - Installer Jest comme test runner
    - Configurer Jest pour Chrome extensions
    - Créer structure tests/ avec sous-dossiers unit/ et property/
    - _Exigences: 12.5_
  
  - [ ] 12.2 Configurer les scripts de test dans package.json
    - Ajouter scripts "test:unit", "test:property", "test:coverage"
    - Configurer seuil de couverture à 85%
    - Configurer 100+ itérations pour chaque test de propriété

- [ ] 13. Checkpoint final - Exécuter tous les tests
  - S'assurer que tous les tests passent, demander confirmation à l'utilisateur si des questions se présentent.

- [ ] 14. Intégration finale et câblage
  - [ ] 14.1 Vérifier que toutes les fonctionnalités sont câblées
    - Tester le flux complet: popup → storage → content → injected → Kahoot
    - Vérifier que le pseudonyme personnalisé apparaît dans le jeu
    - Vérifier que l'A2F est bypassé automatiquement
    - Vérifier que highlight/autoclick fonctionnent toujours
    - _Exigences: 12.1, 12.2, 12.3, 12.4_
  
  - [ ] 14.2 Nettoyer le code et les commentaires
    - Retirer tous les commentaires TODO/FIXME
    - Vérifier qu'aucune référence à OpenAI ne reste
    - Formater le code de manière cohérente
  
  - [ ] 14.3 Mettre à jour la documentation
    - Mettre à jour README.md avec nouvelles fonctionnalités
    - Documenter l'absence d'OpenAI
    - Ajouter instructions pour pseudonyme personnalisé et A2F bypass

## Notes

- Les tâches marquées avec `*` sont optionnelles et peuvent être sautées pour un MVP plus rapide
- Chaque tâche référence les exigences spécifiques pour la traçabilité
- Les checkpoints garantissent une validation incrémentale
- Les tests de propriété valident les propriétés universelles de correction
- Les tests unitaires valident des exemples spécifiques et cas limites
- Le langage d'implémentation est JavaScript (ES6+) pour Chrome Extensions Manifest V3
