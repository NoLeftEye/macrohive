const Big = require('big.js');
const Typing = require('./typing');

const SCALE = 18;
const MAX_DEPTH = 100;
const MAX_LENGTH = 2000;
const ZERO = new Big(0);

class FormulaError extends Error {}

const BARE = /[^\s.+\-*/()"]+/y;
const NUMBER = /(?:\d+(?:\.\d+)?|\.\d+)/y;

// Los nombres con puntos, espacios, operadores o que empiezan por dígito van entre comillas.
function quoteName(name) {
  return /^[\d.]|[\s.+\-*/()"\\]/.test(name) ? JSON.stringify(name) : name;
}

function readName(text, start) {
  if (text[start] === '"') {
    let i = start + 1;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) throw new FormulaError('Falta cerrar unas comillas.');
    try {
      const value = JSON.parse(text.slice(start, i + 1));
      if (typeof value === 'string' && value) return { value, end: i + 1 };
    } catch (error) { /* se informa abajo */ }
    throw new FormulaError('El texto entre comillas no es válido.');
  }
  BARE.lastIndex = start;
  const match = BARE.exec(text);
  if (!match) throw new FormulaError('Falta un nombre de fuente o columna.');
  return { value: match[0], end: start + match[0].length };
}

function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (/\s/.test(char)) { i++; continue; }
    if ('+-*/()'.includes(char)) { tokens.push({ type: 'op', value: char }); i++; continue; }
    if (/\d/.test(char) || (char === '.' && /\d/.test(text[i + 1] || ''))) {
      NUMBER.lastIndex = i;
      const match = NUMBER.exec(text);
      const end = i + match[0].length;
      if (end < text.length && !/[\s+\-*/()]/.test(text[end])) {
        throw new FormulaError('Un número no es válido; escribe entre comillas los nombres que empiezan por dígito.');
      }
      tokens.push({ type: 'num', value: match[0] });
      i = end;
      continue;
    }
    const source = readName(text, i);
    if (text[source.end] !== '.') {
      throw new FormulaError(`Usa Fuente.Columna para referirte a una columna (cerca de ${JSON.stringify(source.value)}).`);
    }
    const column = readName(text, source.end + 1);
    tokens.push({ type: 'ref', source: source.value, column: column.value });
    i = column.end;
  }
  return tokens;
}

function parse(text) {
  if (typeof text !== 'string' || !text.trim()) throw new FormulaError('Escribe una fórmula.');
  if (text.length > MAX_LENGTH) throw new FormulaError(`La fórmula supera los ${MAX_LENGTH} caracteres.`);
  const tokens = tokenize(text);
  let position = 0;
  const peek = () => tokens[position];
  const isOp = (value) => peek() && peek().type === 'op' && peek().value === value;

  function primary(depth) {
    const token = tokens[position++];
    if (!token) throw new FormulaError('La fórmula está incompleta.');
    if (token.type === 'num') return { t: 'num', v: new Big(token.value) };
    if (token.type === 'ref') return { t: 'ref', source: token.source, column: token.column };
    if (token.value === '(') {
      if (depth > MAX_DEPTH) throw new FormulaError('La fórmula tiene demasiados paréntesis anidados.');
      const inner = expression(depth + 1);
      if (!isOp(')')) throw new FormulaError('Falta cerrar un paréntesis.');
      position++;
      return inner;
    }
    throw new FormulaError(`Operador inesperado "${token.value}".`);
  }
  function unary(depth) {
    if (isOp('-') || isOp('+')) {
      const sign = tokens[position++].value;
      if (depth > MAX_DEPTH) throw new FormulaError('La fórmula es demasiado compleja.');
      const operand = unary(depth + 1);
      return sign === '-' ? { t: 'neg', e: operand } : operand;
    }
    return primary(depth);
  }
  function term(depth) {
    let left = unary(depth);
    while (isOp('*') || isOp('/')) {
      const op = tokens[position++].value;
      left = { t: 'bin', op, l: left, r: unary(depth) };
    }
    return left;
  }
  function expression(depth) {
    let left = term(depth);
    while (isOp('+') || isOp('-')) {
      const op = tokens[position++].value;
      left = { t: 'bin', op, l: left, r: term(depth) };
    }
    return left;
  }

  const ast = expression(0);
  if (position < tokens.length) {
    const token = tokens[position];
    throw new FormulaError(token.type === 'op' && token.value === ')'
      ? 'Hay un paréntesis de cierre sin abrir.'
      : 'Falta un operador entre dos valores.');
  }
  return ast;
}

function references(ast, found = []) {
  if (ast.t === 'ref') found.push({ source: ast.source, column: ast.column });
  else if (ast.t === 'neg') references(ast.e, found);
  else if (ast.t === 'bin') { references(ast.l, found); references(ast.r, found); }
  return found;
}

function toBig(value) {
  if (value == null || value === '') return ZERO;
  if (typeof value === 'number') return new Big(value);
  return new Big(value.value);
}

// Devuelve una función que evalúa la fórmula sobre una fila ya tipada.
function compile(ast, resolve) {
  if (ast.t === 'num') return () => ast.v;
  if (ast.t === 'ref') {
    const index = resolve(ast);
    return (row) => toBig(row[index]);
  }
  if (ast.t === 'neg') {
    const inner = compile(ast.e, resolve);
    return (row) => inner(row).times(-1);
  }
  const left = compile(ast.l, resolve);
  const right = compile(ast.r, resolve);
  if (ast.op === '+') return (row) => left(row).plus(right(row));
  if (ast.op === '-') return (row) => left(row).minus(right(row));
  if (ast.op === '*') return (row) => left(row).times(right(row));
  return (row) => {
    const divisor = right(row);
    if (divisor.eq(0)) throw new FormulaError('División entre cero');
    return left(row).div(divisor);
  };
}

function format(value) {
  const rounded = value.round(SCALE);
  const text = rounded.eq(0) ? '0' : rounded.toFixed();
  if (!Typing.decimal(text)) throw new FormulaError('El resultado excede la precisión admitida');
  return text;
}

module.exports = { FormulaError, quoteName, parse, references, compile, format, SCALE };
