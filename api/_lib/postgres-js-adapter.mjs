import { createRequire } from 'node:module';
import { createAdapterFactory } from 'better-auth/adapters';

const require = createRequire(import.meta.url);
const getDatabase = require('./db.js');

function quoteIdentifier(identifier) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(identifier)) {
    throw new Error(`Invalid PostgreSQL identifier: ${identifier}`);
  }
  return `"${identifier}"`;
}

function buildWhere(where, params) {
  if (!where?.length) return '';

  const clauses = where.map(({ field, value, operator, connector, mode }, index) => {
    const column = quoteIdentifier(field);
    const joiner = index === 0 ? '' : connector === 'OR' ? ' OR ' : ' AND ';
    const addParam = (param) => {
      params.push(param);
      return `$${params.length}`;
    };

    if (value === null && operator === 'eq') return `${joiner}${column} IS NULL`;
    if (value === null && operator === 'ne') return `${joiner}${column} IS NOT NULL`;

    if (operator === 'in' || operator === 'not_in') {
      if (!Array.isArray(value)) throw new Error(`Expected an array for ${operator}.`);
      if (!value.length) return `${joiner}${operator === 'in' ? 'FALSE' : 'TRUE'}`;
      const insensitive = mode === 'insensitive' && value.every((item) => typeof item === 'string');
      const placeholders = value.map((item) => {
        const param = addParam(item);
        return insensitive ? `LOWER(${param})` : param;
      }).join(', ');
      const comparator = operator === 'in' ? 'IN' : 'NOT IN';
      const expression = insensitive ? `LOWER(${column})` : column;
      return `${joiner}${expression} ${comparator} (${placeholders})`;
    }

    if (operator === 'contains' || operator === 'starts_with' || operator === 'ends_with') {
      const param = addParam(value);
      const insensitive = mode === 'insensitive';
      const col = insensitive ? `LOWER(${column}::text)` : `${column}::text`;
      const val = insensitive ? `LOWER(${param}::text)` : `${param}::text`;
      if (operator === 'contains') return `${joiner}POSITION(${val} IN ${col}) > 0`;
      if (operator === 'starts_with') return `${joiner}LEFT(${col}, LENGTH(${val})) = ${val}`;
      return `${joiner}RIGHT(${col}, LENGTH(${val})) = ${val}`;
    }

    const sqlOperator = {
      eq: '=',
      ne: '<>',
      lt: '<',
      lte: '<=',
      gt: '>',
      gte: '>=',
    }[operator];
    if (!sqlOperator) throw new Error(`Unsupported PostgreSQL comparison: ${operator}`);

    const param = addParam(value);
    if ((operator === 'eq' || operator === 'ne') && mode === 'insensitive' && typeof value === 'string') {
      const comparison = operator === 'eq' ? '=' : '<>';
      return `${joiner}LOWER(${column}) ${comparison} LOWER(${param})`;
    }
    return `${joiner}${column} ${sqlOperator} ${param}`;
  });

  return ` WHERE ${clauses.join('')}`;
}

function buildAdapter(client, options) {
  return createAdapterFactory({
    config: {
      adapterId: 'postgres-js',
      adapterName: 'PostgreSQL (postgres-js)',
      supportsNumericIds: true,
      supportsDates: true,
      supportsBooleans: true,
      supportsJSON: true,
      supportsArrays: true,
      transaction: async (callback) => client.begin(
        (transaction) => callback(buildAdapter(transaction, options)),
      ),
    },
    adapter: ({ getFieldName }) => {
      const tableName = (model) => quoteIdentifier(model);

      return {
        async create({ model, data }) {
          const columns = Object.keys(data);
          const values = Object.values(data);
          const query = columns.length
            ? `INSERT INTO ${tableName(model)} (${columns.map(quoteIdentifier).join(', ')}) VALUES (${values.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING *`
            : `INSERT INTO ${tableName(model)} DEFAULT VALUES RETURNING *`;
          const rows = await client.unsafe(query, values);
          if (!rows[0]) throw new Error(`PostgreSQL did not return the created ${model} row.`);
          return rows[0];
        },

        async findOne({ model, where }) {
          const params = [];
          const filter = buildWhere(where, params);
          const rows = await client.unsafe(
            `SELECT * FROM ${tableName(model)}${filter} LIMIT 1`,
            params,
          );
          return rows[0] || null;
        },

        async findMany({ model, modelKey, where, limit, offset, sortBy }) {
          const params = [];
          let query = `SELECT * FROM ${tableName(model)}${buildWhere(where, params)}`;
          if (sortBy) {
            query += ` ORDER BY ${quoteIdentifier(getFieldName({ model: modelKey, field: sortBy.field }))} ${sortBy.direction === 'desc' ? 'DESC' : 'ASC'}`;
          }
          params.push(limit);
          query += ` LIMIT $${params.length}`;
          if (offset) {
            params.push(offset);
            query += ` OFFSET $${params.length}`;
          }
          return client.unsafe(query, params);
        },

        async count({ model, where }) {
          const params = [];
          const rows = await client.unsafe(
            `SELECT COUNT(*) AS count FROM ${tableName(model)}${buildWhere(where, params)}`,
            params,
          );
          return Number(rows[0].count);
        },

        async update({ model, where, update }) {
          if (!Object.keys(update).length || !where?.length) return null;
          const params = Object.values(update);
          const assignments = Object.keys(update).map((field, index) => `${quoteIdentifier(field)} = $${index + 1}`);
          const filter = buildWhere(where, params);
          const rows = await client.unsafe(
            `UPDATE ${tableName(model)} SET ${assignments.join(', ')}${filter} RETURNING *`,
            params,
          );
          return rows[0] || null;
        },

        async updateMany({ model, where, update }) {
          if (!where?.length) throw new Error('Refusing to update rows without a filter.');
          if (!Object.keys(update).length) return 0;
          const params = Object.values(update);
          const assignments = Object.keys(update).map((field, index) => `${quoteIdentifier(field)} = $${index + 1}`);
          const filter = buildWhere(where, params);
          const rows = await client.unsafe(
            `UPDATE ${tableName(model)} SET ${assignments.join(', ')}${filter} RETURNING 1`,
            params,
          );
          return rows.length;
        },

        async delete({ model, where }) {
          if (!where?.length) throw new Error('Refusing to delete rows without a filter.');
          const params = [];
          await client.unsafe(
            `DELETE FROM ${tableName(model)}${buildWhere(where, params)}`,
            params,
          );
        },

        async deleteMany({ model, where }) {
          if (!where?.length) throw new Error('Refusing to delete rows without a filter.');
          const params = [];
          const rows = await client.unsafe(
            `DELETE FROM ${tableName(model)}${buildWhere(where, params)} RETURNING 1`,
            params,
          );
          return rows.length;
        },
      };
    },
  })(options);
}

export function createPostgresJsAdapter(client, options) {
  return buildAdapter(client, options);
}

export function postgresJsAdapter(options) {
  return createPostgresJsAdapter(getDatabase(), options);
}
