const test = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');

test('Migrasi gabungan memilih DB_NAME dan tidak berpindah ke database impor manual', async () => {
    const migrate = require('../scripts/migrate');
    const originalConnect = mysql.createConnection;
    const previousName = process.env.DB_NAME;

    try {
        for (const name of [undefined, 'uji_budget_khusus']) {
          for (const roleExists of [false, true]) {
            if (name === undefined) delete process.env.DB_NAME;
            else process.env.DB_NAME = name;

            const calls = [];
            let closed = false;
            mysql.createConnection = async () => ({
                query: async sql => {
                    calls.push(sql);
                    if(sql.includes("recurring_costs LIKE 'interval'"))return [[{Type: "enum('monthly','yearly')"}]];
                    if(sql.includes("transactions LIKE 'type'"))return [[{Type: "enum('income','expense')"}]];
                    if (sql.startsWith('SHOW COLUMNS')) return [roleExists ? [{ Field: 'role', Type:"enum('pending','paid','needs_review')", Null:'YES' }] : []];
                    return [[], []];
                },
                end: async () => { closed = true; }
            });

            await migrate();

            const expected = name || 'asisten_keuangan';
            assert(calls.length > 10);
            assert.match(calls[0], new RegExp('CREATE DATABASE IF NOT EXISTS `' + expected + '`'));
            assert.equal(calls[1], 'USE `' + expected + '`');
            const ddl = calls.find(sql => sql.includes('CREATE TABLE IF NOT EXISTS users'));
            assert.doesNotMatch(ddl, /^\s*(USE|CREATE DATABASE)\b/im);
            const tables = [...ddl.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)/gm)].map(match => match[1]);
            assert.equal(tables.length, Object.keys(require('../src/models').sequelize.models).length);
            assert.equal(new Set(tables).size, tables.length);
            assert(tables.indexOf('users') < tables.indexOf('budget'));
            assert(tables.indexOf('budget') < tables.indexOf('budget_categories'));
            assert(tables.indexOf('users') < tables.indexOf('api_clients'));
            assert(tables.indexOf('api_tiers') < tables.indexOf('api_clients'));
            assert(tables.indexOf('api_clients') < tables.indexOf('api_log'));
            assert.doesNotMatch(calls.join('\n'), /^\s*(DROP|TRUNCATE|DELETE|REPLACE)\b/im);
            assert(calls.includes("SHOW COLUMNS FROM users LIKE 'role'"));
            if (!roleExists) assert(calls.some(sql => /^ALTER TABLE users ADD COLUMN role /.test(sql)));
            assert(closed);
          }
        }
    } finally {
        mysql.createConnection = originalConnect;
        if (previousName === undefined) delete process.env.DB_NAME;
        else process.env.DB_NAME = previousName;
    }
});

test('Jalur kompatibilitas memakai aplikasi dan model Budget utama yang sama', () => {
    const db = require('../src/models');
    assert.equal(require('../index-budget'), require('../index'));
    assert.equal(require('../src/models/Budget'), db.Budget);
    assert.equal(require('../src/models/Budget_categories'), db.BudgetCategory);
    assert.equal(db.Budget.associations.categories.target, db.Category);
    assert.equal(db.Budget.associations.categories.through.model, db.BudgetCategory);
});
