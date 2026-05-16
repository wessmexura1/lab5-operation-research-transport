const rowsInput = document.getElementById("rowsInput");
const colsInput = document.getElementById("colsInput");
const methodSelect = document.getElementById("methodSelect");
const inputArea = document.getElementById("inputArea");
const resultArea = document.getElementById("resultArea");

const EXAMPLE = {
    costs: [
        [350, 830],
        [500, 200],
        [550, 420],
    ],
    supply: [300, 400, 700],
    demand: [1000, 400],
};

function fmt(value) {
    if (Math.abs(value) < 1e-9) return "0";
    const rounded = Math.round(value * 1000000) / 1000000;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

function buildInputTable(costs = null, supply = null, demand = null) {
    const m = Number(rowsInput.value);
    const n = Number(colsInput.value);
    let html = '<div class="table-wrap"><table><thead><tr><th>Постачальник / Споживач</th>';
    for (let j = 0; j < n; j++) html += `<th>С${j + 1}</th>`;
    html += "<th>Запас</th></tr></thead><tbody>";

    for (let i = 0; i < m; i++) {
        html += `<tr><th>П${i + 1}</th>`;
        for (let j = 0; j < n; j++) {
            const v = costs?.[i]?.[j] ?? 0;
            html += `<td><input class="cost" data-i="${i}" data-j="${j}" type="number" value="${v}"></td>`;
        }
        html += `<td><input class="supply" data-i="${i}" type="number" value="${supply?.[i] ?? 0}"></td></tr>`;
    }

    html += "<tr><th>Попит</th>";
    for (let j = 0; j < n; j++) {
        html += `<td><input class="demand" data-j="${j}" type="number" value="${demand?.[j] ?? 0}"></td>`;
    }
    html += "<td>—</td></tr></tbody></table></div>";
    inputArea.innerHTML = html;
}

function readInput() {
    const m = Number(rowsInput.value);
    const n = Number(colsInput.value);
    const costs = Array.from({ length: m }, () => Array(n).fill(0));
    const supply = Array(m).fill(0);
    const demand = Array(n).fill(0);

    document.querySelectorAll(".cost").forEach((el) => {
        costs[Number(el.dataset.i)][Number(el.dataset.j)] = Number(el.value);
    });
    document.querySelectorAll(".supply").forEach((el) => {
        supply[Number(el.dataset.i)] = Number(el.value);
    });
    document.querySelectorAll(".demand").forEach((el) => {
        demand[Number(el.dataset.j)] = Number(el.value);
    });
    return { costs, supply, demand };
}

function clone2D(a) {
    return a.map((row) => row.slice());
}
function key(i, j) {
    return `${i},${j}`;
}
function hasBasis(basis, i, j) {
    return basis.has(key(i, j));
}

function balanceProblem(costs, supply, demand) {
    costs = clone2D(costs);
    supply = supply.slice();
    demand = demand.slice();
    const totalSupply = supply.reduce((a, b) => a + b, 0);
    const totalDemand = demand.reduce((a, b) => a + b, 0);
    let note = "Задача збалансована.";

    if (totalSupply > totalDemand) {
        const diff = totalSupply - totalDemand;
        for (const row of costs) row.push(0);
        demand.push(diff);
        note = `Додано фіктивного споживача з попитом ${diff}.`;
    } else if (totalDemand > totalSupply) {
        const diff = totalDemand - totalSupply;
        costs.push(Array(demand.length).fill(0));
        supply.push(diff);
        note = `Додано фіктивного постачальника із запасом ${diff}.`;
    }
    return { costs, supply, demand, note };
}

function northWest(costs, supply, demand) {
    const m = supply.length,
        n = demand.length;
    const plan = Array.from({ length: m }, () => Array(n).fill(0));
    const basis = new Set();
    const s = supply.slice(),
        d = demand.slice();
    let i = 0,
        j = 0;
    while (i < m && j < n) {
        const x = Math.min(s[i], d[j]);
        plan[i][j] = x;
        basis.add(key(i, j));
        s[i] -= x;
        d[j] -= x;
        if (Math.abs(s[i]) < 1e-9 && Math.abs(d[j]) < 1e-9) {
            if (j + 1 < n) basis.add(key(i, j + 1));
            i++;
            j++;
        } else if (Math.abs(s[i]) < 1e-9) {
            i++;
        } else {
            j++;
        }
    }
    fixDegeneracy(costs, basis, plan);
    return { plan, basis, label: "Північно-західний кут" };
}

function minCost(costs, supply, demand) {
    const m = supply.length,
        n = demand.length;
    const plan = Array.from({ length: m }, () => Array(n).fill(0));
    const basis = new Set();
    const s = supply.slice(),
        d = demand.slice();
    const activeRows = new Set([...Array(m).keys()]);
    const activeCols = new Set([...Array(n).keys()]);

    while (activeRows.size && activeCols.size) {
        let best = null;
        for (const i of activeRows) {
            for (const j of activeCols) {
                if (!best || costs[i][j] < best.cost) best = { i, j, cost: costs[i][j] };
            }
        }
        const x = Math.min(s[best.i], d[best.j]);
        plan[best.i][best.j] = x;
        basis.add(key(best.i, best.j));
        s[best.i] -= x;
        d[best.j] -= x;
        if (Math.abs(s[best.i]) < 1e-9) activeRows.delete(best.i);
        if (Math.abs(d[best.j]) < 1e-9) activeCols.delete(best.j);
    }
    fixDegeneracy(costs, basis, plan);
    return { plan, basis, label: "Мінімальна вартість" };
}

function vogel(costs, supply, demand) {
    const m = supply.length,
        n = demand.length;
    const plan = Array.from({ length: m }, () => Array(n).fill(0));
    const basis = new Set();
    const s = supply.slice(),
        d = demand.slice();
    const rows = new Set([...Array(m).keys()]);
    const cols = new Set([...Array(n).keys()]);

    function penalty(values) {
        const sorted = values.slice().sort((a, b) => a - b);
        if (sorted.length === 0) return -Infinity;
        if (sorted.length === 1) return sorted[0];
        return sorted[1] - sorted[0];
    }

    while (rows.size && cols.size) {
        let best = { type: null, idx: -1, penalty: -Infinity };
        for (const i of rows) {
            const values = [...cols].map((j) => costs[i][j]);
            const p = penalty(values);
            if (p > best.penalty) best = { type: "row", idx: i, penalty: p };
        }
        for (const j of cols) {
            const values = [...rows].map((i) => costs[i][j]);
            const p = penalty(values);
            if (p > best.penalty) best = { type: "col", idx: j, penalty: p };
        }

        let cell = null;
        if (best.type === "row") {
            const i = best.idx;
            for (const j of cols) if (!cell || costs[i][j] < cell.cost) cell = { i, j, cost: costs[i][j] };
        } else {
            const j = best.idx;
            for (const i of rows) if (!cell || costs[i][j] < cell.cost) cell = { i, j, cost: costs[i][j] };
        }

        const x = Math.min(s[cell.i], d[cell.j]);
        plan[cell.i][cell.j] = x;
        basis.add(key(cell.i, cell.j));
        s[cell.i] -= x;
        d[cell.j] -= x;
        if (Math.abs(s[cell.i]) < 1e-9) rows.delete(cell.i);
        if (Math.abs(d[cell.j]) < 1e-9) cols.delete(cell.j);
    }
    fixDegeneracy(costs, basis, plan);
    return { plan, basis, label: "Метод Фогеля" };
}

function fixDegeneracy(costs, basis, plan) {
    const m = costs.length,
        n = costs[0].length;
    const target = m + n - 1;
    while (basis.size < target) {
        let added = false;
        const cells = [];
        for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) cells.push({ i, j, cost: costs[i][j] });
        cells.sort((a, b) => a.cost - b.cost);
        for (const c of cells) {
            if (basis.has(key(c.i, c.j))) continue;
            if (!pathExists(basis, m, n, `r${c.i}`, `c${c.j}`)) {
                basis.add(key(c.i, c.j));
                plan[c.i][c.j] = 0;
                added = true;
                break;
            }
        }
        if (!added) break;
    }
}

function graphFromBasis(basis, m, n) {
    const g = new Map();
    for (let i = 0; i < m; i++) g.set(`r${i}`, []);
    for (let j = 0; j < n; j++) g.set(`c${j}`, []);
    for (const item of basis) {
        const [i, j] = item.split(",").map(Number);
        g.get(`r${i}`).push(`c${j}`);
        g.get(`c${j}`).push(`r${i}`);
    }
    return g;
}

function pathExists(basis, m, n, start, target) {
    return findNodePath(basis, m, n, start, target).length > 0;
}

function findNodePath(basis, m, n, start, target) {
    const g = graphFromBasis(basis, m, n);
    const queue = [start];
    const prev = new Map([[start, null]]);
    while (queue.length) {
        const cur = queue.shift();
        if (cur === target) break;
        for (const nxt of g.get(cur) || []) {
            if (!prev.has(nxt)) {
                prev.set(nxt, cur);
                queue.push(nxt);
            }
        }
    }
    if (!prev.has(target)) return [];
    const path = [];
    let cur = target;
    while (cur !== null) {
        path.push(cur);
        cur = prev.get(cur);
    }
    return path.reverse();
}

function computePotentials(costs, basis) {
    const m = costs.length,
        n = costs[0].length;
    const u = Array(m).fill(null),
        v = Array(n).fill(null);
    u[0] = 0;
    let changed = true;
    while (changed) {
        changed = false;
        for (const item of basis) {
            const [i, j] = item.split(",").map(Number);
            if (u[i] !== null && v[j] === null) {
                v[j] = costs[i][j] - u[i];
                changed = true;
            } else if (u[i] === null && v[j] !== null) {
                u[i] = costs[i][j] - v[j];
                changed = true;
            }
        }
    }
    for (let i = 0; i < m; i++) if (u[i] === null) u[i] = 0;
    for (let j = 0; j < n; j++) if (v[j] === null) v[j] = 0;
    return { u, v };
}

function computeEvaluations(costs, basis, u, v) {
    const m = costs.length,
        n = costs[0].length;
    const evals = Array.from({ length: m }, () => Array(n).fill(null));
    let best = null;
    for (let i = 0; i < m; i++) {
        for (let j = 0; j < n; j++) {
            if (basis.has(key(i, j))) continue;
            const value = u[i] + v[j] - costs[i][j];
            evals[i][j] = value;
            if (value > 1e-9 && (!best || value > best.value)) best = { i, j, value };
        }
    }
    return { evals, best };
}

function buildCycle(basis, m, n, enterI, enterJ) {
    const path = findNodePath(basis, m, n, `r${enterI}`, `c${enterJ}`);
    if (!path.length) return [];
    const pathEdges = [];
    for (let k = 0; k < path.length - 1; k++) {
        const a = path[k],
            b = path[k + 1];
        let i, j;
        if (a[0] === "r") {
            i = Number(a.slice(1));
            j = Number(b.slice(1));
        } else {
            i = Number(b.slice(1));
            j = Number(a.slice(1));
        }
        pathEdges.push({ i, j });
    }
    const cycle = [{ i: enterI, j: enterJ, sign: "+" }];
    const reversed = pathEdges.reverse();
    for (let k = 0; k < reversed.length; k++) {
        cycle.push({ ...reversed[k], sign: k % 2 === 0 ? "-" : "+" });
    }
    return cycle;
}

function iteratePotentials(costs, initial) {
    let plan = clone2D(initial.plan);
    let basis = new Set(initial.basis);
    const m = costs.length,
        n = costs[0].length;
    const iterations = [];
    let safety = 0;

    while (safety++ < 50) {
        const { u, v } = computePotentials(costs, basis);
        const { evals, best } = computeEvaluations(costs, basis, u, v);
        iterations.push({
            plan: clone2D(plan),
            basis: new Set(basis),
            u,
            v,
            evals,
            entering: best,
            cost: totalCost(plan, costs),
            cycle: null,
            theta: null,
        });
        if (!best) break;

        const cycle = buildCycle(basis, m, n, best.i, best.j);
        const minus = cycle.filter((c) => c.sign === "-");
        const theta = Math.min(...minus.map((c) => plan[c.i][c.j]));
        for (const c of cycle) {
            plan[c.i][c.j] += c.sign === "+" ? theta : -theta;
            if (Math.abs(plan[c.i][c.j]) < 1e-9) plan[c.i][c.j] = 0;
        }
        basis.add(key(best.i, best.j));
        const leaving = minus.find((c) => Math.abs(plan[c.i][c.j]) < 1e-9) || minus[0];
        basis.delete(key(leaving.i, leaving.j));
        iterations[iterations.length - 1].cycle = cycle;
        iterations[iterations.length - 1].theta = theta;
        iterations[iterations.length - 1].leaving = leaving;
    }
    return { plan, basis, iterations, cost: totalCost(plan, costs) };
}

function totalCost(plan, costs) {
    let sum = 0;
    for (let i = 0; i < plan.length; i++) for (let j = 0; j < plan[i].length; j++) sum += plan[i][j] * costs[i][j];
    return sum;
}

function planTable(plan, costs, title) {
    let html = `<h3>${title}</h3><div class="table-wrap"><table><thead><tr><th></th>`;
    for (let j = 0; j < costs[0].length; j++) html += `<th>С${j + 1}</th>`;
    html += "<th>Разом</th></tr></thead><tbody>";
    for (let i = 0; i < costs.length; i++) {
        html += `<tr><th>П${i + 1}</th>`;
        let rowSum = 0;
        for (let j = 0; j < costs[0].length; j++) {
            rowSum += plan[i][j];
            html += `<td class="cost-cell"><span class="alloc">${fmt(plan[i][j])}</span><span class="cost">c=${fmt(costs[i][j])}</span></td>`;
        }
        html += `<td>${fmt(rowSum)}</td></tr>`;
    }
    html += "</tbody></table></div>";
    return html;
}

function evalTable(iter) {
    let html = '<div class="table-wrap"><table><thead><tr><th>Потенціали / оцінки</th>';
    for (let j = 0; j < iter.v.length; j++) html += `<th>С${j + 1}<br>v=${fmt(iter.v[j])}</th>`;
    html += "</tr></thead><tbody>";
    for (let i = 0; i < iter.u.length; i++) {
        html += `<tr><th>П${i + 1}<br>u=${fmt(iter.u[i])}</th>`;
        for (let j = 0; j < iter.v.length; j++) {
            const val = iter.evals[i][j];
            html += `<td>${val === null ? "базис" : fmt(val)}</td>`;
        }
        html += "</tr>";
    }
    html += "</tbody></table></div>";
    return html;
}

function solve() {
    try {
        const input = readInput();
        const balanced = balanceProblem(input.costs, input.supply, input.demand);
        const method = methodSelect.value;
        let initial;
        if (method === "nw") initial = northWest(balanced.costs, balanced.supply, balanced.demand);
        else if (method === "min") initial = minCost(balanced.costs, balanced.supply, balanced.demand);
        else initial = vogel(balanced.costs, balanced.supply, balanced.demand);

        const solved = iteratePotentials(balanced.costs, initial);

        let html = `<div class="notice"><b>Тип задачі:</b> мінімізація транспортних витрат.<br><b>${balanced.note}</b><br><b>Початковий план:</b> ${initial.label}.<br><b>Мінімальна вартість:</b> ${fmt(solved.cost)}</div>`;
        html += planTable(initial.plan, balanced.costs, "Початковий опорний план");

        solved.iterations.forEach((it, index) => {
            html += `<h3>Ітерація ${index + 1}</h3>`;
            html += planTable(it.plan, balanced.costs, `План на ітерації ${index + 1}`);
            html += evalTable(it);
            if (it.entering) {
                html += `<p class="small">Вводимо x${it.entering.i + 1}${it.entering.j + 1}, оцінка = ${fmt(it.entering.value)}. Перерозподіл θ = ${fmt(it.theta)}.</p>`;
            } else {
                html += '<p class="small">Додатні оцінки відсутні, план оптимальний.</p>';
            }
        });

        html += planTable(solved.plan, balanced.costs, "Оптимальний план перевезень");
        html += `<div class="notice"><b>Відповідь:</b> мінімальні витрати становлять ${fmt(solved.cost)}.</div>`;
        resultArea.className = "result";
        resultArea.innerHTML = html;
    } catch (e) {
        resultArea.className = "result error";
        resultArea.textContent = "Помилка розрахунку: " + e.message;
        console.error(e);
    }
}

function loadExample() {
    rowsInput.value = EXAMPLE.supply.length;
    colsInput.value = EXAMPLE.demand.length;
    methodSelect.value = "nw";
    buildInputTable(EXAMPLE.costs, EXAMPLE.supply, EXAMPLE.demand);
    resultArea.className = "result muted";
    resultArea.textContent = "Приклад з лекції завантажено. Натисніть «Розв’язати».";
}

document.getElementById("buildBtn").addEventListener("click", () => buildInputTable());
document.getElementById("solveBtn").addEventListener("click", solve);
document.getElementById("clearBtn").addEventListener("click", () => {
    resultArea.className = "result muted";
    resultArea.textContent = "Дані ще не розраховано.";
});
document.getElementById("loadExampleBtn").addEventListener("click", loadExample);

buildInputTable(EXAMPLE.costs, EXAMPLE.supply, EXAMPLE.demand);
