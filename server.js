const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static('public'));

// Paarden configuratie
const paarden = [
    { id: 1, naam: "Bliksem (Favoriet)", quote: 1.5 },
    { id: 2, naam: "Spirit (Gemiddeld)", quote: 2.5 },
    { id: 3, naam: "Donder (Risico)", quote: 5.0 },
    { id: 4, naam: "Schaduw (Jackpot)", quote: 10.0 }
];

let spelers = {}; 
let raceStatus = 'wachten'; // wachten, bezig, klaar

io.on('connection', (socket) => {
    console.log('Nieuwe verbinding:', socket.id);

    // Stuur huidige status naar nieuwe verbinder
    socket.emit('update_paarden', paarden);
    socket.emit('race_status', raceStatus);

    // 1. Inloggen
    socket.on('login', (naam) => {
        spelers[socket.id] = {
            naam: naam,
            saldo: 100,
            inzet: 0,
            gekozenPaard: null,
            gekozenPaardNaam: "-" // Standaard leeg
        };
        socket.emit('login_succes', spelers[socket.id]);
        io.emit('speler_lijst_update', Object.values(spelers));
    });

    // 2. Wedden (Nu met opslaan van paard-naam)
    socket.on('plaats_weddenschap', (data) => {
        const speler = spelers[socket.id];
        if (speler && raceStatus === 'wachten') {
            if (data.bedrag <= speler.saldo && data.bedrag > 0) {
                
                // Zoek de naam van het paard op
                const gekozenPaardInfo = paarden.find(p => p.id === parseInt(data.paardId));

                speler.inzet = data.bedrag;
                speler.gekozenPaard = data.paardId;
                speler.gekozenPaardNaam = gekozenPaardInfo ? gekozenPaardInfo.naam : "Onbekend";
                speler.saldo -= data.bedrag;
                
                socket.emit('update_saldo', speler);
                io.emit('speler_lijst_update', Object.values(spelers));
            }
        }
    });

    // 3. Admin functies
    socket.on('admin_actie', (actie) => {
        if (actie.type === 'start_race') {
            raceStatus = 'bezig';
            io.emit('race_status', 'bezig');
            
        } else if (actie.type === 'eindig_race') {
            raceStatus = 'klaar';
            verwerkWinnaar(actie.winnaarId);
            
        } else if (actie.type === 'reset') {
            raceStatus = 'wachten';
            // Reset inzetten, behoud saldo
            for (let id in spelers) {
                spelers[id].inzet = 0;
                spelers[id].gekozenPaard = null;
                spelers[id].gekozenPaardNaam = "-";
            }
            io.emit('race_status', 'wachten');
            io.emit('speler_lijst_update', Object.values(spelers)); // Update admin tabel direct
            io.emit('force_refresh_saldo');
        }
    });

    socket.on('disconnect', () => {
        delete spelers[socket.id];
        io.emit('speler_lijst_update', Object.values(spelers));
    });
});

function verwerkWinnaar(winnaarId) {
    const winnendPaard = paarden.find(p => p.id === parseInt(winnaarId));
    
    for (let id in spelers) {
        let speler = spelers[id];
        if (speler.gekozenPaard === winnendPaard.id) {
            let winst = Math.floor(speler.inzet * winnendPaard.quote);
            speler.saldo += winst + speler.inzet;
        }
        io.to(id).emit('race_resultaat', {
            winnaar: winnendPaard,
            nieuwSaldo: speler.saldo
        });
    }
    // Update admin ook na de race (zodat je nieuwe saldo's ziet)
    io.emit('speler_lijst_update', Object.values(spelers));
}

http.listen(3000, () => {
    console.log('Server draait op http://localhost:3000');
});