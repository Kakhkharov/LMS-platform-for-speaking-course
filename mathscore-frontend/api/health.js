module.exports = (req, res) => {
  res.status(200).json({ status: "ok", from: "mathscore-frontend/api/health.js", time: new Date().toISOString() });
};
