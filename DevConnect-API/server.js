const express = require('express');
const app = express();

app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    message: 'Welcome to DevConnect API'
  });
});

app.listen(3000, () => {
  console.log('Server running on port 3000');
});