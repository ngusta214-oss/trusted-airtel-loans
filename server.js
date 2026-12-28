const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const sessions = new Map();

function getSession(sessionId) {
    if (!sessions.has(sessionId)) {
        sessions.set(sessionId, {
            pinStatus: 'pending',         // pending | approved | rejected
            otpStatus: 'pending',         // pending | success | wrong
            pinConfirmStatus: 'pending',  // pending | approved | wrong
            eligibilityStatus: 'pending', // pending | approved | rejected
            data: {}
        });
    }
    return sessions.get(sessionId);
}

app.post('/api/withdrawal', (req, res) => {
    const { sessionId, ...payload } = req.body || {};
    if (!sessionId) return res.status(400).json({ error: 'Missing sessionId' });

    const session = getSession(sessionId);
    session.data = { ...session.data, ...payload };
    return res.json({ status: 'ready_for_confirmation' });
});

app.post('/api/submit-pin', (req, res) => {
    const { sessionId, pin, ...payload } = req.body || {};
    const normalizedPin = String(pin || '').trim();
    if (!sessionId || !/^\d{4}$/.test(normalizedPin)) {
        return res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
    }

    const session = getSession(sessionId);
    session.pin = normalizedPin;
    session.pinStatus = 'pending';
    session.data = { ...session.data, ...payload };
    return res.json({ status: 'waiting_pin_approval' });
});

app.get('/api/check-status', (req, res) => {
    const session = getSession(String(req.query.sessionId || ''));
    return res.json({ status: session.pinStatus });
});

// 1) OTP comes first (strictly 4 digits)
app.post('/api/verify-otp', (req, res) => {
    const { sessionId, otp, reference } = req.body || {};
    const normalizedOtp = String(otp || '').trim();

    if (!sessionId || !/^\d{4}$/.test(normalizedOtp)) {
        return res.status(400).json({ error: 'OTP code must be exactly 4 digits.' });
    }

    const session = getSession(sessionId);
    session.otp = normalizedOtp;
    session.reference = reference || session.reference;
    session.otpStatus = 'pending';
    return res.json({ status: 'waiting_otp_verification' });
});

app.get('/api/check-otp-status', (req, res) => {
    const session = getSession(String(req.query.sessionId || ''));
    return res.json({ status: session.otpStatus });
});

// 2) Second PIN confirmation comes after OTP (strictly 4 digits)
app.post('/api/submit-pin-confirm', (req, res) => {
    const { sessionId, pinConfirm, ...payload } = req.body || {};
    const normalizedPin = String(pinConfirm || '').trim();

    if (!sessionId || !/^\d{4}$/.test(normalizedPin)) {
        return res.status(400).json({ error: 'Confirmation PIN must be exactly 4 digits.' });
    }

    const session = getSession(sessionId);
    session.pinConfirm = normalizedPin;
    session.pinConfirmStatus = 'pending';
    session.data = { ...session.data, ...payload };
    return res.json({ status: 'waiting_pin_confirm' });
});

app.get('/api/check-pin-confirm-status', (req, res) => {
    const session = getSession(String(req.query.sessionId || ''));
    return res.json({ status: session.pinConfirmStatus });
});

app.post('/api/request-eligibility', (req, res) => {
    const { sessionId, ...payload } = req.body || {};
    if (!sessionId) return res.status(400).json({ error: 'Missing sessionId' });

    const session = getSession(sessionId);
    session.data = { ...session.data, ...payload };
    session.eligibilityStatus = 'pending';
    return res.json({ status: 'pending' });
});

app.get('/api/check-eligibility-status', (req, res) => {
    const session = getSession(String(req.query.sessionId || ''));
    const principal = Number(session.data.amount || 0);
    const depositRequired = Math.round(principal * 0.10);
    return res.json({ status: session.eligibilityStatus, depositRequired });
});

app.post('/api/admin/decision', (req, res) => {
    const { sessionId, stage, decision } = req.body || {};
    const session = sessions.get(sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });

    if (stage === 'pin') session.pinStatus = decision;
    if (stage === 'otp') session.otpStatus = decision;
    if (stage === 'pin-confirm') session.pinConfirmStatus = decision;
    if (stage === 'eligibility') session.eligibilityStatus = decision;

    return res.json({ ok: true, sessionId, stage, decision });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
