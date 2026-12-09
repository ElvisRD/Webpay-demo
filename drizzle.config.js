const { defineConfig } = require('drizzle-kit');

module.exports = defineConfig({
  dialect: 'sqlite',
  schema: './src/schema.js',
  out: './drizzle',
  dbCredentials: {
    url: './data.sqlite',
  },
});
