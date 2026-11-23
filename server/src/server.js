const express = require('express');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running gamed gdn :) ' });
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
