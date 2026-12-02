const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const Chat = require('./models/Chat');

const path = require('path');

// Load env vars from parent directory
dotenv.config({ path: path.join(__dirname, '../.env') });

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '50mb' })); // Increased limit for base64 images

app.use((req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
    res.setHeader('Cross-Origin-Embedder-Policy', 'unsafe-none');
    next();
});

let isConnected = false;
const connectDB = async () => {
    if (isConnected || mongoose.connection.readyState >= 1) return;
    try {
        if (!process.env.MONGODB_URI) {
            console.warn('MONGODB_URI not provided.');
            return;
        }
        await mongoose.connect(process.env.MONGODB_URI);
        isConnected = true;
    } catch (err) {
        console.error('MongoDB Connection Error:', err);
    }
};

app.use(async (req, res, next) => {
    await connectDB();
    next();
});

// Routes

// Save or Update Chat
app.post('/api/chats', async (req, res) => {
    try {
        console.log('Received chat sync request:', req.body.sessionId);
        console.log('Payload userId:', req.body.userId, 'Email:', req.body.email); // Debug Log
        const { sessionId, messages, title, Image, username, userId, email } = req.body;

        const update = {
            $set: {
                messages,
                updatedAt: Date.now()
            },
            $setOnInsert: {
                username: username || 'User',
                sessionId
            }
        };

        if (title) update.$set.title = title;
        if (Image) update.$set.Image = Image;
        // Update user info if provided (associating guest chat with user)
        if (userId) update.$set.userId = userId;
        if (email) update.$set.email = email;

        const chat = await Chat.findOneAndUpdate(
            { sessionId },
            update,
            { new: true, upsert: true, setDefaultsOnInsert: true }
        );

        console.log('Chat saved successfully. ID:', chat._id, 'User:', chat.userId); // Debug Log
        res.status(200).json(chat);
    } catch (err) {
        console.error('Error saving chat:', err.message);
        // console.error(err.stack); // Reduce noise
        res.status(500).json({ error: 'Server error', details: err.message });
    }
});

// Get User Chats
app.get('/api/chats', async (req, res) => {
    try {
        const chats = await Chat.find({ isDeleted: false }).sort({ updatedAt: -1 });
        res.status(200).json(chats);
    } catch (err) {
        console.error('Error fetching chats:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get Single Chat
app.get('/api/chats/:sessionId', async (req, res) => {
    try {
        const chat = await Chat.findOne({ sessionId: req.params.sessionId });
        if (!chat) return res.status(404).json({ error: 'Chat not found' });
        res.status(200).json(chat);
    } catch (err) {
        console.error('Error fetching chat:', err);
        res.status(500).json({ error: 'Server error' });
    }
});

const User = require('./models/User');
const LoginHistory = require('./models/LoginHistory');
const { generateStylistReply } = require('./services/geminiService');

// Gemini AI Proxy Route (keeps GEMINI_API_KEY strictly server-side)
app.post('/api/gemini', async (req, res) => {
    try {
        const { currentMessage, images, isShopMode } = req.body || {};

        if (currentMessage !== undefined && typeof currentMessage !== 'string') {
            return res.status(400).json({ error: 'Invalid currentMessage format' });
        }
        if (images !== undefined && !Array.isArray(images)) {
            return res.status(400).json({ error: 'Invalid images format' });
        }

        const reply = await generateStylistReply({
            currentMessage,
            images,
            isShopMode: Boolean(isShopMode),
        });

        res.status(200).json(reply);
    } catch (err) {
        console.error('Gemini API Error:', err?.message || err);
        res.status(500).json({ error: 'Failed to generate AI response' });
    }
});

// ... existing imports ...

// Auth Route
app.post('/api/auth/google', async (req, res) => {
    try {
        const { token, userInfo } = req.body;
        // Note: In a production app, verify the token with Google's API here.
        // For this implementation, we trust the client-side info or verify if possible.

        const { email, name, picture, sub } = userInfo; // 'sub' is googleId

        let user = await User.findOne({ googleId: sub });

        if (!user) {
            user = new User({
                googleId: sub,
                email,
                name,
                avatar: picture,
                userType: 'LookBook user',
                auth_type: 'google'
            });
            await user.save();
        } else {
            // Update info if changed
            user.name = name;
            user.avatar = picture;
            await user.save();
        }

        // Log History
        const history = new LoginHistory({
            userId: user._id,
            email: user.email,
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
            device: 'pc', // Defaulting to pc as requested
            loginStatus: 'success',
            failureReason: null,
            status: 'success'
        });
        await history.save();

        res.status(200).json({ user, message: 'Login successful' });

    } catch (err) {
        console.error('Auth Error:', err);
        res.status(500).json({ error: 'Authentication failed' });
    }
});

// Serve static files from the React frontend app only when not running on Vercel
if (!process.env.VERCEL) {
    app.use(express.static(path.join(__dirname, '../dist')));

    // Anything that doesn't match the above, send back index.html
    app.use((req, res) => {
        res.sendFile(path.join(__dirname, '../dist/index.html'));
    });
}

if (process.env.NODE_ENV !== 'production' || !process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

module.exports = app;
