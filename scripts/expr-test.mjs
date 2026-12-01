// Asserts for lib/film/expr.ts and lib/film/flags.ts (design-final §1.3, WP0).
// Run: node scripts/expr-test.mjs   (Node ≥22.18 runs the .ts imports directly by stripping types)
import assert from "node:assert/strict";
import { compile, evalNum, tryEval, vars, normCdf, ExprError } from "../lib/film/expr.ts";

let n = 0;
const near = (got, want, tol, what) => {
  n++;
  assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`);
};
const eq = (got, want, what) => { n++; assert.equal(got, want, what); };
const bad = (src, what, scope) => {
  n++;
  assert.throws(() => (scope ? evalNum(src, scope) : compile(src)), ExprError, `${what}: '${src}' should be rejected`);
};

// spec asserts
near(evalNum("sqrt(960000)"), 979.796, 5e-4, "sqrt(960000)");
near(evalNum("N(0.7693)"), 0.7791, 1e-4, "N(0.7693)");
eq(evalNum("argmin(3,1,2)"), 1, "argmin(3,1,2)");

// precedence and unary minus
eq(evalNum("1+2*3"), 7, "1+2*3");
eq(evalNum("(1+2)*3"), 9, "(1+2)*3");
eq(evalNum("2^3^2"), 512, "^ is right-assoc");
eq(evalNum("-2^2"), -4, "-2^2");
eq(evalNum("(-2)^2"), 4, "(-2)^2");
eq(evalNum("2^-1"), 0.5, "2^-1");
eq(evalNum("3--2"), 5, "3--2");
eq(evalNum("-3*-2"), 6, "-3*-2");
eq(evalNum("10-4-3"), 3, "left-assoc minus");
eq(evalNum("24/4/2"), 3, "left-assoc divide");
eq(evalNum("1+2<4"), 1, "comparison is lowest");
eq(evalNum("2*3>=7"), 0, ">=");
eq(evalNum("2==2"), 1, "==");
eq(evalNum("1.5e3+.5"), 1500.5, "number forms");

// functions
near(evalNum("ln(exp(2))"), 2, 1e-12, "ln/exp");
eq(evalNum("log(1000)"), 3, "log10");
eq(evalNum("abs(-4)"), 4, "abs");
eq(evalNum("min(4,2,8)"), 2, "min");
eq(evalNum("max(4,2,8)"), 8, "max");
eq(evalNum("if(1<2,10,20)"), 10, "if true");
eq(evalNum("if(0,10,20)"), 20, "if false");
eq(evalNum("clamp(5,0,3)"), 3, "clamp hi");
eq(evalNum("clamp(-1,0,3)"), 0, "clamp lo");
eq(evalNum("argmin(5,9,4,4)"), 2, "argmin first tie");
near(normCdf(0), 0.5, 1e-7, "N(0)");
near(evalNum("N(-1.96)"), 0.025, 1e-4, "N(-1.96)");
near(evalNum("N(1)+N(-1)"), 1, 1e-7, "N symmetry");
near(evalNum("pi"), Math.PI, 0, "pi");

// variables, indexed names, x
near(evalNum("sqrt(2*D*S/(h*C))", { D: 12000, S: 4000, h: 0.2, C: 500 }), 979.796, 5e-4, "EOQ");
near(evalNum("12000*4000/x + 100*x/2", { x: 979.796 }), 97979.6, 0.1, "TC at Q*");
eq(Math.round(evalNum("48e6/x+50*x", { x: 500 })), 121000, "cost table Q=500");
eq(Math.round(evalNum("48e6/x+50*x", { x: 1500 })), 107000, "cost table Q=1500");
const P1 = { D: 120000, S: 100, h: 0.2, C_0: 3, C_1: 2.96, C_2: 2.92, q_1: 5000, q_2: 10000 };
const Q_2 = evalNum("sqrt(2*D*S/(h*C_2))", P1);
near(Q_2, 6410, 1, "all-unit Q_2");
eq(evalNum("if(Q_2<q_2,1,0)", { ...P1, Q_2 }), 1, "pick case_2");
const TC_2 = evalNum("D/Qs_2*S + Qs_2/2*h*C_2 + D*C_2", { ...P1, Qs_2: evalNum("max(Q_2,q_2)", { ...P1, Q_2 }) });
near(TC_2, 354520, 1, "all-unit TC_2");
eq(evalNum("argmin(TC_0,TC_1,TC_2)", { TC_0: 361000, TC_1: 361780, TC_2 }), 2, "best bracket");

// vars()
assert.deepEqual(vars("sqrt(2*D*S/(h*C_2)) + max(x, pi)"), ["D", "S", "h", "C_2", "x"]); n++;
assert.deepEqual(compile("a+b*a").vars, ["a", "b"]); n++;

// rejected
bad("y+1", "unknown name at eval", { x: 1 });
bad("foo(2)", "unknown function");
bad("sqrt", "function without call");
bad("2 3", "two values");
bad("2(3)", "implicit multiply");
bad("(1+2", "unclosed paren");
bad("1+2)", "extra close paren");
bad("1+", "trailing operator");
bad("", "empty");
bad("*2", "leading binary");
bad("max()", "empty call");
bad("max(1,)", "empty argument");
bad("if(1,2)", "wrong arity");
bad("1,2", "comma outside call");
bad("2 # 3", "unknown char");
bad("alert(1)", "no eval");
n++; assert.throws(() => compile("a+b", ["a"]), ExprError, "known list rejects b");
n++; assert.doesNotThrow(() => compile("a+b", ["a", "b"]));
eq(tryEval("1/0"), null, "tryEval non-finite");
eq(tryEval("zz"), null, "tryEval unknown");
eq(tryEval("2+2"), 4, "tryEval ok");

// flags: server side (no window) follows the env only
{
  delete globalThis.window;
  process.env.NEXT_PUBLIC_FILM_V2 = "";
  const off = await import("../lib/film/flags.ts?off");
  eq(off.FILM_V2, false, "flag off without env");
  eq(off.filmV2(), false, "filmV2() off without env");
  // browser: ?v=2 turns it on and is remembered; ?v=1 forgets it
  const store = new Map();
  const ls = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = { location: { search: "?v=2" }, localStorage: ls };
  eq(off.filmV2(), true, "?v=2 on");
  eq(store.get("film.v"), "2", "?v=2 remembered");
  globalThis.window.location.search = "";
  eq(off.filmV2(), true, "remembered without ?v");
  globalThis.window.location.search = "?v=1";
  eq(off.filmV2(), false, "?v=1 off");
  globalThis.window.location.search = "";
  eq(off.filmV2(), false, "forgotten after ?v=1");
  // storage that throws must not break it
  globalThis.window = { location: { search: "" }, get localStorage() { throw new Error("blocked"); } };
  eq(off.filmV2(), false, "blocked storage is safe");
  globalThis.window.location.search = "?v=2";
  eq(off.filmV2(), true, "blocked storage, ?v=2 still on");
  // the older key still counts
  store.clear();
  store.set("film.v2", "1");
  globalThis.window = { location: { search: "" }, localStorage: ls };
  eq(off.filmV2(), true, "old key film.v2 still on");
  delete globalThis.window;
  eq(off.v2RoutesOff(), false, "routes open without env");
  process.env.FILM_V2 = "0";
  eq(off.v2RoutesOff(), true, "FILM_V2=0 closes the routes");
  delete process.env.FILM_V2;
  process.env.NEXT_PUBLIC_FILM_V2 = "";
  process.env.FILM_V2 = "1";
  const on = await import("../lib/film/flags.ts?on");
  eq(on.FILM_V2, true, "flag on with env");
  eq(on.FILM_V2_SERVER, true, "server flag on with env");
}

console.log(`expr-test: ${n} asserts passed`);
