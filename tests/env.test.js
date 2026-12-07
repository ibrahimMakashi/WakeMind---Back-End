const {loadConfig, dbNameFromUri} = require('../src/config/env');
const {BASE_ENV} = require('./helpers');

describe('loadConfig', () => {
  it('accepts a valid environment and applies defaults', () => {
    const config = loadConfig(BASE_ENV);
    expect(config.port).toBe(3000);
    expect(config.dbName).toBe('wakemind-test');
    expect(config.accessTokenTtlSeconds).toBe(900);
    expect(config.offlineGraceDays).toBe(7);
    expect(config.adminEmails).toEqual(['admin@example.com']);
  });

  it('lists every problem at once', () => {
    expect(() => loadConfig({})).toThrow(/MONGODB_URI is required[\s\S]*JWT_SECRET/);
  });

  it('refuses the ragDB database in any letter case', () => {
    const uri = 'mongodb+srv://u:p@cluster.example.net/ragDB?appName=x';
    expect(() => loadConfig({...BASE_ENV, MONGODB_URI: uri})).toThrow(/belongs to another project/);
    expect(() => loadConfig({...BASE_ENV, MONGODB_URI: uri.replace('ragDB', 'RAGDB')})).toThrow(/another project/);
  });

  it('requires the connection string to name a database', () => {
    expect(() => loadConfig({...BASE_ENV, MONGODB_URI: 'mongodb+srv://u:p@cluster.example.net/?appName=x'})).toThrow(
      /must name a database/,
    );
  });

  it('rejects a short JWT secret', () => {
    expect(() => loadConfig({...BASE_ENV, JWT_SECRET: 'short'})).toThrow(/at least 32/);
  });

  it('rejects a port that is not a whole number', () => {
    expect(() => loadConfig({...BASE_ENV, PORT: 'abc'})).toThrow(/PORT must be/);
  });

  it('splits and lowercases admin emails', () => {
    const config = loadConfig({...BASE_ENV, ADMIN_EMAILS: ' A@x.com, b@y.com ,'});
    expect(config.adminEmails).toEqual(['a@x.com', 'b@y.com']);
  });
});

describe('dbNameFromUri', () => {
  it('reads the database name with and without options', () => {
    expect(dbNameFromUri('mongodb+srv://u:p@h.net/wakemind-dev?appName=x')).toBe('wakemind-dev');
    expect(dbNameFromUri('mongodb://localhost:27017/wakemind')).toBe('wakemind');
    expect(dbNameFromUri('mongodb://localhost:27017')).toBe('');
  });
});
