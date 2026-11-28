const Settings = {
  OnlineWindowMs: 60000,
};

const LastSeen = new Map();

function TouchPresence(userId) {
  LastSeen.set(userId, Date.now());
}

function ClearPresence(userId) {
  LastSeen.delete(userId);
}

function IsOnline(userId) {
  return Date.now() - (LastSeen.get(userId) || 0) < Settings.OnlineWindowMs;
}

module.exports = { TouchPresence, ClearPresence, IsOnline };
