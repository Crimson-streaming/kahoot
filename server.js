const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const Kahoot = require('kahoot.js-latest');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static('.'));

let sessions = {}; // socket.id -> { bots: [], pin: '', correctSequence: null }

// Génère toutes les permutations de [0,1,2,3] pour l'A2F
function getPermutations(array) {
    let result = [];
    const permute = (arr, m = []) => {
        if (arr.length === 0) {
            result.push(m);
        } else {
            for (let i = 0; i < arr.length; i++) {
                let curr = arr.slice();
                let next = curr.splice(i, 1);
                permute(curr.slice(), m.concat(next));
            }
        }
    };
    permute(array);
    return result;
}

// Contournement du Namerator - Version simplifiée qui fonctionne
function bypassNamerator(bot, customName) {
    // Note: kahoot.js-latest gère déjà namerator correctement
    // On ne fait rien ici pour ne pas casser la connexion
    // Le nom personnalisé est passé directement via bot.join(pin, name)
    return bot;
}

// Gestionnaire A2F amélioré
class TwoFactorAuthHandler {
    constructor(session, socket) {
        this.session = session;
        this.socket = socket;
        this.permutations = getPermutations([0, 1, 2, 3]);
        this.nextPermutationIndex = 0;
        this.correctSequence = null;
        this.pendingBots = new Map(); // botId -> bot
    }
    
    getNextPermutation() {
        if (this.nextPermutationIndex >= this.permutations.length) {
            this.nextPermutationIndex = 0;
        }
        return this.permutations[this.nextPermutationIndex++];
    }
    
    registerBot(bot, botName, botId) {
        this.pendingBots.set(botId, { bot, botName });
    }
    
    async handleTwoFactorReset(bot, botName, botId) {
        if (this.correctSequence) {
            // Utiliser la séquence correcte déjà trouvée
            try {
                await bot.answerTwoFactorAuth(this.correctSequence);
                console.log(`[A2F] ✓ Bot ${botName} utilise séquence correcte:`, this.correctSequence);
            } catch (e) {
                console.error(`[A2F] Erreur bot ${botName}:`, e.message);
            }
        } else {
            // Essayer une nouvelle permutation
            const attempt = this.getNextPermutation();
            try {
                await bot.answerTwoFactorAuth(attempt);
                bot._lastA2FAttempt = attempt;
                console.log(`[A2F] ? Bot ${botName} essaie:`, attempt);
            } catch (e) {
                console.error(`[A2F] Erreur tentative ${botName}:`, e.message);
            }
        }
    }
    
    async onTwoFactorCorrect(bot, botName, botId) {
        if (!this.correctSequence && bot._lastA2FAttempt) {
            this.correctSequence = bot._lastA2FAttempt;
            this.session.correctSequence = this.correctSequence;
            console.log(`[A2F] ✅ SÉQUENCE CORRECTE TROUVÉE:`, this.correctSequence);
            
            // Propager immédiatement à tous les bots en attente
            await this.propagateToWaitingBots();
        }
        
        // Retirer ce bot de la liste d'attente
        this.pendingBots.delete(botId);
    }
    
    async propagateToWaitingBots() {
        if (!this.correctSequence) return;
        
        console.log(`[A2F] 📤 Propagation à ${this.pendingBots.size} bots en attente...`);
        
        for (const [botId, {bot, botName}] of this.pendingBots.entries()) {
            try {
                await bot.answerTwoFactorAuth(this.correctSequence);
                console.log(`[A2F] ✓ Propagé à ${botName}`);
            } catch (e) {
                console.error(`[A2F] Erreur propagation ${botName}:`, e.message);
            }
        }
    }
}


io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    sessions[socket.id] = { bots: [], pin: '', correctSequence: null };

    socket.on('deploy_bots', async (data) => {
        const { pin, botName, count } = data;
        
        // Validation des entrées
        if (!pin || !botName || !count) {
            socket.emit('deploy_progress', { 
                percent: 0, 
                message: '❌ Données invalides (PIN, nom ou nombre manquant)', 
                badge: 'Error' 
            });
            return;
        }
        
        console.log(`[Deploy] 📋 PIN: ${pin}, Nom: ${botName}, Count: ${count}`);
        
        const session = sessions[socket.id];
        session.pin = pin;

        socket.emit('deploy_progress', { 
            percent: 5, 
            message: '🚀 Initialisation du déploiement...', 
            badge: 'Starting' 
        });

        let connectedCount = 0;
        let failedCount = 0;
        let completionSent = false;
        let lastError = '';

        const getProgressPercent = () => {
            return 15 + Math.floor(((connectedCount + failedCount) / count) * 80);
        };

        const emitDeployComplete = () => {
            if (completionSent || connectedCount + failedCount < count) return;
            completionSent = true;
            socket.emit('deploy_complete', {
                botsJoined: connectedCount,
                botsFailed: failedCount,
                lastError,
                correctSequence: session.correctSequence
            });
        };
        
        // Gestionnaire A2F pour cette session
        const a2fHandler = new TwoFactorAuthHandler(session, socket);

        socket.emit('deploy_progress', { 
            percent: 10, 
            message: `🤖 Création de ${count} bots...`, 
            badge: 'Creating' 
        });

        for (let i = 0; i < count; i++) {
            const bot = new Kahoot();
            // Nom unique pour chaque bot: Bot0, Bot1, Bot2, etc.
            const name = `${botName}${i}`;
            const botId = `bot_${i}`;
            let settled = false;

            const markJoined = () => {
                if (settled) return;
                settled = true;
                connectedCount++;
                console.log(`[Join] ✅ Bot ${name} connecté! (${connectedCount}/${count})`);

                socket.emit('deploy_progress', {
                    percent: getProgressPercent(),
                    message: `✅ ${name} connecté (${connectedCount}/${count})`,
                    badge: 'Joining'
                });

                emitDeployComplete();
            };

            const markFailed = (errorMsg) => {
                if (settled) return;
                settled = true;
                failedCount++;
                lastError = errorMsg || 'Request failed or timed out.';

                console.error(`[Error] ❌ Bot ${name} échec:`, lastError);

                socket.emit('deploy_progress', {
                    percent: getProgressPercent(),
                    message: `❌ ${name}: ${lastError.substring(0, 50)}`,
                    badge: 'Error'
                });

                emitDeployComplete();
            };
            
            console.log(`[Bot] Création du bot ${name}`);
            
            // === ÉVÉNEMENTS A2F === 
            // Note: kahoot.js-latest gère l'A2F automatiquement
            // On garde juste les logs pour debugging
            bot.on('TwoFactorReset', () => {
                console.log(`[A2F] Bot ${name} - TwoFactorReset (géré automatiquement)`);
            });

            bot.on('TwoFactorCorrect', () => {
                console.log(`[A2F] ✅ Bot ${name} - TwoFactorCorrect!`);
            });
            
            bot.on('TwoFactorWrong', () => {
                console.log(`[A2F] ❌ Bot ${name} - TwoFactorWrong`);
            });
            
            // Capturer les erreurs
            bot.on('error', (error) => {
                console.error(`[Error] Bot ${name} error event:`, error);
            });

            // === ÉVÉNEMENTS KAHOOT ===
            bot.on('Joined', () => {
                markJoined();
            });
            
            bot.on('Disconnect', (reason) => {
                console.log(`[Disconnect] Bot ${name}:`, reason);
            });
            
            // Écouter les questions (premier bot seulement)
            if (i === 0) {
                bot.on('QuestionStart', (question) => {
                    console.log('[Question] ❓ Question Start!');
                    socket.emit('question_start');
                });
            }

            // === CONNEXION AU JEU ===
            console.log(`[Connect] 🔌 Tentative de connexion bot ${name} au PIN ${pin}...`);
            
            try {
                // Lancer la connexion (asynchrone)
                bot.join(pin, name).then(() => {
                    console.log(`[Connect] ✓ Bot ${name} - Promise resolved`);
                    markJoined();
                }).catch(err => {
                    // Convertir l'objet erreur en string lisible
                    let errorMsg = 'Erreur inconnue';
                    if (err) {
                        if (err.message) {
                            errorMsg = err.message;
                        } else if (err.description) {
                            errorMsg = err.description;
                        } else {
                            try {
                                errorMsg = JSON.stringify(err);
                            } catch {
                                errorMsg = String(err);
                            }
                        }
                    }
                    
                    if (err?.stack) console.error(`[Error] Stack:`, err.stack);
                    markFailed(errorMsg);
                });
            } catch (err) {
                const errorMsg = err?.message || err?.toString() || 'Exception lors de la connexion';
                console.error(`[Error] Exception stack:`, err?.stack);
                markFailed(errorMsg);
            }
            
            // Ajouter à la session
            session.bots.push(bot);
            
            // Délai anti-rate-limit (progressif)
            const delay = i < 5 ? 200 : (i < 20 ? 150 : 100);
            await new Promise(r => setTimeout(r, delay));
        }
        
        console.log(`[Deploy] 🎯 ${count} bots lancés, en attente des connexions...`);
    });

    socket.on('send_answer', ({ answerIndex, isRandom }) => {
        const session = sessions[socket.id];
        if (!session || !session.bots) return;
        
        let answered = 0;
        session.bots.forEach(bot => {
            try {
                if (isRandom) {
                    bot.answer(Math.floor(Math.random() * 4));
                } else {
                    bot.answer(answerIndex);
                }
                answered++;
            } catch(e) {
                console.error('[Answer] Erreur:', e.message);
            }
        });
        
        console.log(`[Answer] 📝 ${answered} bots ont répondu`);
    });

    socket.on('disconnect_bots', () => {
        const session = sessions[socket.id];
        if (session && session.bots) {
            console.log(`[Disconnect] 🔌 Déconnexion de ${session.bots.length} bots`);
            session.bots.forEach(bot => {
                try { bot.leave(); } catch (e) {}
            });
            session.bots = [];
        }
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
        const session = sessions[socket.id];
        if (session && session.bots) {
            session.bots.forEach(bot => {
                try { bot.leave(); } catch (e) {}
            });
        }
        delete sessions[socket.id];
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Kahoot Bot Backend running on http://localhost:${PORT}`);
  console.log(`📱 Open http://localhost:${PORT} in your browser`);
});
