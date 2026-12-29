/* Human-scale deductions use clues and the current board, never stored solutions. */
(function (root) {
  'use strict';
  const C = root.AlibiCore,
    X = C.extras;
  const at = C.at;
  const lineName = (axis, line) =>
    axis ? 'Column ' + String.fromCharCode(65 + line) : 'Row ' + (line + 1);
  const conflict = (message, cells) => ({ rule: 'Revisit a conflict', message, cells });
  function aquariumDeduction(p, s) {
    const n = p.size,
      integers = (a, length, max) =>
        Array.isArray(a) &&
        a.length === length &&
        Array.from(a).every((v) => Number.isInteger(v) && v >= 0 && v <= max);
    // Validate just the public geometry, within the published definition limits.
    // validateDefinition also checks the stored answer, so it cannot be used here.
    if (
      !Number.isInteger(n) ||
      n < 3 ||
      n > 7 ||
      !integers(p.tanks, n * n, 9) ||
      !integers(p.rowTargets, n, n) ||
      !integers(p.colTargets, n, n)
    )
      return null;
    const count = Math.max(...p.tanks) + 1;
    if (new Set(p.tanks).size !== count) return null;
    const rows = X.tankRows(p),
      cells = rows.map((_, t) => C.range(n * n).filter((i) => p.tanks[i] === t));
    for (const group of cells) {
      const seen = new Set([group[0]]),
        queue = [group[0]];
      while (queue.length)
        for (const j of X.adj(queue.pop(), n))
          if (group.includes(j) && !seen.has(j)) {
            seen.add(j);
            queue.push(j);
          }
      if (seen.size !== group.length) return null;
    }
    if (!integers(s?.levels, count, n) || s.levels.some((v, t) => v > rows[t].length)) return null;
    const issues = C.registry.aquarium.validate(p, s);
    if (issues.length) return conflict(issues[0].message, issues[0].cells);
    if (p.rowTargets.reduce((a, b) => a + b, 0) !== p.colTargets.reduce((a, b) => a + b, 0))
      return null;

    // Player levels, including zero, are tentative: only clues narrow these domains.
    const domains = rows.map((r) => C.range(r.length + 1)),
      targets = [...p.rowTargets, ...p.colTargets],
      contributions = domains.map((levels, t) =>
        levels.map((level) => {
          const counts = X.lineCounts(
            p,
            X.aquariumCells(p, {
              levels: rows.map((_, k) => (k === t ? level : 0)),
            }),
          );
          return [...counts.rows, ...counts.cols];
        }),
      ),
      reasons = rows.map(() => []),
      used = rows.map(() => new Set());
    let changed = true;
    // Every changed pass removes at least one level; at most 10 * 8 levels exist.
    while (changed) {
      changed = false;
      for (let line = 0; line < targets.length; line++) {
        const target = targets[line],
          prefix = [new Set([0])],
          suffix = [];
        const sums = (from, t) =>
          new Set(
            [...from]
              .flatMap((sum) => domains[t].map((v) => sum + contributions[t][v][line]))
              .filter((sum) => sum <= target),
          );
        for (let t = 0; t < count; t++) prefix[t + 1] = sums(prefix[t], t);
        if (!prefix[count].has(target)) return null;
        suffix[count] = new Set([0]);
        for (let t = count - 1; t >= 0; t--) suffix[t] = sums(suffix[t + 1], t);
        const previous = used.map((clues) => new Set(clues));
        for (let t = 0; t < count; t++) {
          const others = new Set(
              [...prefix[t]]
                .flatMap((a) => [...suffix[t + 1]].map((b) => a + b))
                .filter((sum) => sum <= target),
            ),
            next = domains[t].filter((v) => others.has(target - contributions[t][v][line]));
          if (next.length === domains[t].length) continue;
          if (!next.length) return null;
          const dependencies = new Set();
          for (let k = 0; k < count; k++)
            if (k !== t && contributions[k].some((v) => v[line]))
              for (const clue of previous[k]) dependencies.add(clue);
          for (const clue of dependencies) used[t].add(clue);
          used[t].add(line);
          reasons[t].push({
            line,
            others: [...others],
            water: next.map((v) => contributions[t][v][line]),
            dependencies: [...dependencies].filter((clue) => clue !== line),
          });
          domains[t] = next;
          changed = true;
        }
      }
    }
    // Line support alone cannot certify global consistency. Offer guidance only
    // when propagation itself supplies a complete public-clue witness; no search.
    if (domains.some((d) => d.length !== 1)) return null;
    const levels = domains.map((d) => d[0]);
    if (!C.registry.aquarium.complete(p, { levels })) return null;
    const tank = levels.findIndex((level, t) => level !== s.levels[t]);
    if (tank < 0) return null;
    const label = (line) => lineName(line >= n ? 1 : 0, line % n),
      amounts = (values) => {
        const sorted = [...new Set(values)].sort((a, b) => a - b);
        return (
          sorted.join(' or ') + (sorted.length === 1 && sorted[0] === 1 ? ' square' : ' squares')
        );
      },
      explanation = reasons[tank]
        .map(
          ({ line, others, water, dependencies }) =>
            `${label(line)} needs ${targets[line]} water square${targets[line] === 1 ? '' : 's'}. ` +
            (dependencies.length
              ? `Using ${dependencies
                  .sort((a, b) => a - b)
                  .map((clue) => `${label(clue)} (${targets[clue]})`)
                  .join(', ')}, `
              : '') +
            `${dependencies.length ? 'the' : 'The'} other tanks are limited to ${amounts(others)} there, leaving ${amounts(water)} for this tank.`,
        )
        .join(' '),
      level = levels[tank],
      action =
        level === 0
          ? 'Drain this tank; it must stay dry.'
          : `Fill its bottom ${level === 1 ? 'row' : level + ' rows'}, through Row ${rows[tank][level - 1] + 1}.`;
    return {
      rule: 'A forced waterline',
      message: `Focus on tank ${String.fromCharCode(65 + tank)} at ${at(cells[tank][0], n)}. ${explanation} ${action}`,
      cells: cells[tank],
      clues: [...used[tank]]
        .sort((a, b) => a - b)
        .map((line) => ({ axis: line >= n ? 1 : 0, line: line % n })),
      tank,
      level,
      // Deliberately no value: Club interprets that field as an applicable cell move.
    };
  }
  // Alibi files: record a direct clue, then a row or column with one option left, then follow a
  // linked room/object clue. Marks are -1 open, 0 no, 1 yes; a yes rules out its row and column.
  // Results carry `mark` but no `value`: these grids take 'mark' moves, not single-cell values.
  function dossierDeduction(p, s) {
    const n = p.size,
      cell = (k, r, c) => k * n * n + r * n + c,
      known = (k, r, c) => {
        const m = s.marks[cell(k, r, c)];
        if (m !== -1) return m;
        for (let j = 0; j < n; j++)
          if (
            (j !== c && s.marks[cell(k, r, j)] === 1) ||
            (j !== r && s.marks[cell(k, j, c)] === 1)
          )
            return 0;
        return -1;
      },
      thing = (k, c) => `the ${p.categories[k].values[c]}`,
      verb = (k, yes) => (k ? (yes ? 'carried' : 'did not carry') : yes ? 'was in' : 'was not in'),
      hint = (rule, message, k, r, c, value) => ({
        rule,
        message,
        cells: [cell(k, r, c)],
        mark: { cell: cell(k, r, c), value },
      });
    const direct = p.clues.flatMap((cl, i) =>
      cl.kind === 'link'
        ? []
        : [{ cl, i, want: cl.kind === 'eq' ? 1 : 0, have: known(cl.cat, cl.who, cl.value) }],
    );
    // A contradicted clue outranks a fresh suggestion.
    for (const { cl, i, want, have } of direct)
      if (have === 1 - want)
        return conflict(`Clue ${i + 1} says: ${X.dossierClue(p, cl)} Your marks disagree.`, [
          cell(cl.cat, cl.who, cl.value),
        ]);
    for (const { cl, i, want, have } of direct) {
      if (have === -1)
        return hint(
          'A clue to record',
          `Clue ${i + 1}: ${X.dossierClue(p, cl)} Mark ${want ? 'yes' : 'no'} for ${p.people[cl.who]} and ${thing(cl.cat, cl.value)}.`,
          cl.cat,
          cl.who,
          cl.value,
          want,
        );
    }
    for (let k = 0; k < 2; k++)
      for (let line = 0; line < n; line++)
        for (const byPerson of [true, false]) {
          const at = (j) => (byPerson ? [line, j] : [j, line]),
            states = C.range(n).map((j) => known(k, ...at(j)));
          if (states.includes(1)) continue;
          const open = states.flatMap((v, j) => (v === -1 ? [j] : []));
          if (!open.length)
            return conflict(
              `${byPerson ? p.people[line] : thing(k, line)} has no ${byPerson ? p.categories[k].name.toLowerCase() : 'person'} left.`,
              [],
            );
          if (open.length > 1) continue;
          const [r, c] = at(open[0]);
          return hint(
            'Only one option left',
            byPerson
              ? `Every other ${p.categories[k].name.toLowerCase()} is ruled out for ${p.people[r]}, so ${p.people[r]} ${verb(k, true)} ${thing(k, c)}.`
              : `Everyone else is ruled out for ${thing(k, c)}, so ${p.people[r]} ${verb(k, true)} it.`,
            k,
            r,
            c,
            1,
          );
        }
    for (const [i, cl] of p.clues.entries()) {
      if (cl.kind !== 'link') continue;
      for (let r = 0; r < n; r++) {
        const room = known(0, r, cl.a),
          object = known(1, r, cl.b),
          [from, to, value] =
            room !== -1 && object === -1
              ? [0, 1, room]
              : object !== -1 && room === -1
                ? [1, 0, object]
                : [];
        if (from === undefined) continue;
        const name = p.people[r],
          ends = [thing(0, cl.a), thing(1, cl.b)];
        return hint(
          'Follow a linked clue',
          `Clue ${i + 1}: ${X.dossierClue(p, cl)} ${name} ${verb(from, value)} ${ends[from]}, so ${name} ${verb(to, value)} ${ends[to]}.`,
          to,
          r,
          to ? cl.b : cl.a,
          value,
        );
      }
    }
    // Both grids are full, and a broken clue was reported before this.
    if (X.dossierAssignments(p, s).some((v) => v < 0)) return null;
    return {
      rule: 'Name the person',
      message: `Both grids are full and every clue fits. One thing is left: ${X.dossierQuestion(p)} Choose a name in the final deduction, below the grids.`,
      cells: [],
    };
  }
  // Witness statements: suppose each person in turn, and count the accounts that would be true.
  function witnessDeduction(p) {
    const tested = p.people.flatMap((name, who) => {
      const right = p.statements.flatMap((c, i) => (X.truth(c, who) ? [i + 1] : []));
      if (right.length === p.trueCount) return [];
      const listed = right.length
        ? `account${right.length === 1 ? '' : 's'} ${right.join(', ')} would be true`
        : 'no account would be true';
      return `Suppose ${name} ${X.witnessAction(p)}: ${listed}. The evidence says exactly ${p.trueCount}, so ${name} is ruled out.`;
    });
    return (
      tested.length && {
        rule: 'Test each person',
        message: `${tested.join('\n')}\nThat leaves one person. Choose that name below the accounts.`,
        cells: [],
      }
    );
  }
  // Number trails: a missing number lies on the path between its nearest placed neighbours,
  // so it sits within reach of both through open squares. Distances never use the answer.
  function* trailSteps(p, s) {
    const n = p.size,
      last = n * n,
      where = new Map(),
      reach = new Map();
    s.cells.forEach((v, i) => v > 0 && where.set(v, i));
    if (!where.size) return;
    const placed = [...where.keys()].sort((a, b) => a - b),
      steps = (v) => {
        if (!reach.has(v)) {
          const d = Array(last).fill(Infinity),
            queue = [where.get(v)];
          d[queue[0]] = 0;
          for (const i of queue)
            for (const j of X.adj(i, n))
              if (!s.cells[j] && d[j] === Infinity) {
                d[j] = d[i] + 1;
                queue.push(j);
              }
          reach.set(v, d);
        }
        return reach.get(v);
      },
      open = C.range(last).filter((i) => !s.cells[i]),
      fitting = s.cells.map(() => []),
      spots = new Map();
    for (let m = 1; m <= last; m++) {
      if (where.has(m)) continue;
      const below = placed.filter((v) => v < m).at(-1),
        above = placed.find((v) => v > m),
        cells = open.filter(
          (i) =>
            (below === undefined || steps(below)[i] <= m - below) &&
            (above === undefined || steps(above)[i] <= above - m),
        ),
        between = [below, above]
          .filter((v) => v !== undefined)
          .map(
            (v) =>
              `within ${Math.abs(m - v)} step${Math.abs(m - v) === 1 ? '' : 's'} of ${v} at ${at(where.get(v), n)}`,
          )
          .join(' and ');
      if (!cells.length)
        return yield conflict(
          `No open square is ${between}, where ${m} must go.`,
          [below, above].filter((v) => v !== undefined).map((v) => where.get(v)),
        );
      if (cells.length === 1)
        yield {
          rule: 'Only one square in reach',
          message: `${m} must be ${between}. Only ${at(cells[0], n)} is in reach of ${below !== undefined && above !== undefined ? 'both' : 'it'}.`,
          cells,
          value: m,
        };
      spots.set(m, cells);
      for (const i of cells) fitting[i].push(m);
    }
    for (const i of open) {
      const fits = fitting[i];
      if (!fits.length) return yield conflict(`No missing number can reach ${at(i, n)}.`, [i]);
      if (fits.length === 1)
        yield {
          rule: 'Only one number reaches',
          message: `Every square holds a number, and ${fits[0]} is the only missing number that can reach ${at(i, n)} from its neighbours in the trail.`,
          cells: [i],
          value: fits[0],
        };
    }
    return spots;
  }
  function tentConflicts(p, s) {
    const issues = C.registry.tents.validate(p, s),
      tents = s.cells.flatMap((v, i) => (v === 1 ? [i] : []));
    // Reverse the matching sides: every placed tent needs its own tree, not vice versa.
    if (!X.matchTrees({ size: p.size, trees: tents }, p.trees))
      issues.push({ message: 'Each tent needs a different adjacent tree.', cells: tents });
    return issues;
  }
  // Crime scenes: candidates come from AlibiAssist.reason (furniture, taken rows/columns and
  // clues about one person), then pair clues prune them to a fixpoint. Never reads the solution.
  function sceneDeduction(p, s) {
    const assist = root.AlibiAssist;
    if (!assist) return null;
    const n = p.size,
      placed = s.placements || {},
      isPlaced = (id) => Number.isInteger(placed[id]),
      name = (id) => p.people.find((x) => x.id === id)?.name || id,
      inLine = (axis, line) => (c) => (axis ? c % n === line : Math.floor(c / n) === line),
      unplaced = p.people.filter((x) => !isPlaced(x.id));
    if (!unplaced.length)
      return s.accused == null
        ? {
            rule: 'Time to accuse',
            message:
              'Everyone is placed and no clue is broken. Exactly one suspect shares the victim’s room: choose them in the final deduction and make your accusation.',
            cells: [],
          }
        : null;
    const cand = new Map(),
      pairClues = new Map(unplaced.map((x) => [x.id, new Set()]));
    for (const x of unplaced)
      cand.set(
        x.id,
        C.range(n * n).filter((c) => !assist.reason(p, s, c, null, x.id)),
      );
    const spots = (id) => (isPlaced(id) ? [placed[id]] : cand.get(id));
    for (let changed = true, pass = 0; changed && pass < unplaced.length * n * n; pass++) {
      changed = false;
      for (const cl of p.clues) {
        if (!cl.other) continue;
        for (const [me, them, mine] of [
          [cl.who, cl.other, true],
          [cl.other, cl.who, false],
        ]) {
          if (!cand.has(me)) continue;
          const keep = cand
            .get(me)
            .filter((c) =>
              spots(them).some(
                (d) =>
                  d !== c &&
                  Math.floor(d / n) !== Math.floor(c / n) &&
                  d % n !== c % n &&
                  (mine ? C.scenePair(p, cl, c, d) : C.scenePair(p, cl, d, c)),
              ),
            );
          if (keep.length < cand.get(me).length) {
            cand.set(me, keep);
            // Name the whole chain: this clue, plus whatever narrowed the other person.
            const chain = pairClues.get(me);
            chain.add(cl);
            for (const dep of pairClues.get(them) || []) chain.add(dep);
            // ...including pair clues that tie them to someone already placed.
            for (const own of p.clues)
              if (
                (own.who === them && (!own.other || isPlaced(own.other))) ||
                (own.other === them && isPlaced(own.who))
              )
                chain.add(own);
            changed = true;
          }
        }
      }
    }
    const empty = unplaced.find((x) => !cand.get(x.id).length);
    if (empty)
      return conflict(
        `With your placements, ${empty.name} has no square left that fits the rows, columns, furniture and clues. Revisit an earlier placement.`,
        [],
      );
    const only = (id, cell) => {
      // Explain what removed the other squares, naming the clues that did it.
      const furniture = new Set(p.objects.map((o) => o.cell)),
        taken = Object.values(placed),
        blocked = [],
        texts = new Set([...pairClues.get(id)].map((cl) => C.clueText(p, cl)));
      for (const c of C.range(n * n)) {
        if (furniture.has(c)) blocked[0] = 'furniture';
        else if (taken.some((j) => Math.floor(j / n) === Math.floor(c / n) || j % n === c % n))
          blocked[1] = 'rows and columns already taken';
        else if (assist.reason(p, s, c, null, id)) texts.add(assist.reason(p, s, c, null, id));
      }
      return {
        rule: 'Only one square left',
        message: `${name(id)} can only stand at ${at(cell, n)}. The rest are blocked by ${blocked.filter(Boolean).join(' and ') || 'the clues'}.${texts.size ? ` Clues: ${[...texts].join(' ')}` : ''}`,
        cells: [cell],
        person: id,
        // Deliberately no value: a scene move is a placement, not a single-cell value.
      };
    };
    for (const x of unplaced) if (cand.get(x.id).length === 1) return only(x.id, cand.get(x.id)[0]);
    for (const axis of [0, 1])
      for (let line = 0; line < n; line++) {
        const here = inLine(axis, line);
        if (Object.values(placed).some(here)) continue;
        const can = unplaced.filter((x) => cand.get(x.id).some(here));
        if (!can.length)
          return conflict(
            `${lineName(axis, line)} has no square left for anyone. Revisit an earlier placement.`,
            [],
          );
        if (can.length > 1) continue;
        const cells = cand.get(can[0].id).filter(here);
        // The line rule forces the square; the person's other squares are not blocked.
        if (cells.length === 1)
          return {
            rule: 'Only one square left',
            message: `${lineName(axis, line)} must hold ${can[0].name}: nobody else has a square left in it, and ${at(cells[0], n)} is ${can[0].name}'s only open square there.`,
            cells,
            person: can[0].id,
          };
        return {
          rule: axis ? 'Only one person fits a column' : 'Only one person fits a row',
          message: `${lineName(axis, line)} must hold ${can[0].name}: nobody else has a square left in it.`,
          cells,
        };
      }
    return null;
  }
  // Crime scenes again, for the boards where nobody has one square left yet. Every step here only
  // takes squares away and remembers why, so the story told is the part that leads to the answer.
  function sceneAhead(p, s, until) {
    const assist = root.AlibiAssist,
      n = p.size,
      lineOf = [(c) => Math.floor(c / n), (c) => c % n],
      name = (id) => p.people.find((x) => x.id === id).name,
      ids = p.people.map((x) => x.id),
      apart = (c, d) => lineOf[0](c) !== lineOf[0](d) && lineOf[1](c) !== lineOf[1](d),
      either = (words) => words.join(', ').replace(/, ([^,]*)$/, ' or $1'),
      squares = (cells) => either(cells.map((c) => at(c, n)));
    // One branch of thought: who can still stand where, and which step took each square.
    const branch = (from) => ({
      left: new Map(ids.map((id) => [id, from ? from.left.get(id).slice() : []])),
      why: new Map(ids.map((id) => [id, new Map(from?.why.get(id))])),
    });
    const start = branch(),
      known = new Set(); // the steps every branch stands on
    let count = 0;
    for (const id of ids)
      start.left.set(
        id,
        Number.isInteger(s.placements[id])
          ? [s.placements[id]]
          : C.range(n * n).filter((c) => !assist.reason(p, s, c, null, id)),
      );
    const fresh = new Map(start.left);
    const causes = (b, id, test) =>
      [...b.why.get(id)].filter(([c]) => test(c)).map(([, step]) => step);
    // Takes the squares of one person that fail the test; `because` gives the steps it stands on.
    const cut = (b, id, keep, text, because) => {
      const before = b.left.get(id),
        after = before.filter(keep);
      if (after.length === before.length) return null;
      const gone = before.filter((c) => !after.includes(c)),
        from = new Set(because(gone));
      // "Only here" and "nowhere" also stand on everything that took this person's squares before.
      if (after.length < 2) for (const x of b.why.get(id).values()) from.add(x);
      const step = { id, text, gone, after, from: [...from], order: (count += 1) };
      for (const c of gone) b.why.get(id).set(c, step);
      b.left.set(id, after);
      if (b === start) known.add(step);
      return step;
    };
    const RULES = [
      // A clue about two people.
      function* (b) {
        for (const cl of p.clues.filter((x) => x.other))
          for (const [me, them, fits] of [
            [cl.who, cl.other, (c, d) => C.scenePair(p, cl, c, d)],
            [cl.other, cl.who, (c, d) => C.scenePair(p, cl, d, c)],
          ]) {
            const works = (c) => b.left.get(them).some((d) => apart(c, d) && fits(c, d));
            yield () =>
              cut(b, me, works, C.clueText(p, cl), (gone) =>
                causes(b, them, (d) => gone.some((c) => apart(c, d) && fits(c, d))),
              );
          }
      },
      // A row or column that only one person can take, or that one person needs.
      function* (b) {
        for (const axis of [0, 1])
          for (let line = 0; line < n; line++) {
            const here = (c) => lineOf[axis](c) === line,
              can = ids.filter((id) => b.left.get(id).some(here));
            if (can.length === 1)
              yield () =>
                cut(
                  b,
                  can[0],
                  here,
                  `${lineName(axis, line)} must hold ${name(can[0])}: nobody else has a square left in it.`,
                  () => ids.filter((id) => id !== can[0]).flatMap((id) => causes(b, id, here)),
                );
            const needs = ids.find((id) => b.left.get(id).length && b.left.get(id).every(here));
            if (needs)
              for (const id of ids)
                if (id !== needs)
                  yield () =>
                    cut(
                      b,
                      id,
                      (c) => !here(c),
                      `${name(needs)} needs ${lineName(axis, line)
                        .toLowerCase()
                        .replace(/ (.)$/, (x) =>
                          x.toUpperCase(),
                        )}, so nobody else can stand there.`,
                      () => causes(b, needs, (c) => !here(c)),
                    );
          }
      },
      // Two people who share two rows or columns between them.
      function* (b) {
        for (const axis of [0, 1])
          for (let i = 0; i < n; i++)
            for (let j = i + 1; j < n; j++) {
              const here = (c) => [i, j].includes(lineOf[axis](c)),
                two = ids.filter((id) => b.left.get(id).length && b.left.get(id).every(here));
              if (two.length !== 2) continue;
              const label = [i, j]
                .map((line) => lineName(axis, line).slice(axis ? 7 : 4))
                .join(' and ');
              for (const id of ids)
                if (!two.includes(id))
                  yield () =>
                    cut(
                      b,
                      id,
                      (c) => !here(c),
                      `${name(two[0])} and ${name(two[1])} need ${axis ? 'columns' : 'rows'} ${label} between them, so nobody else can stand there.`,
                      () => two.flatMap((x) => causes(b, x, (c) => !here(c))),
                    );
            }
      },
      // The victim shares a room with exactly one suspect.
      function* (b) {
        const v = p.victim,
          room = (c) => p.rooms[c],
          fixed = (id) => b.left.get(id).length === 1,
          text = `${name(v)} shared a room with exactly one suspect.`;
        yield () =>
          cut(
            b,
            v,
            (c) => {
              const sure = ids.filter(
                  (id) => id !== v && fixed(id) && room(b.left.get(id)[0]) === room(c),
                ),
                can = ids.filter(
                  (id) =>
                    id !== v && b.left.get(id).some((d) => apart(c, d) && room(d) === room(c)),
                );
              return can.length && sure.length < 2;
            },
            text,
            (gone) =>
              ids
                .filter((id) => id !== v)
                .flatMap((id) =>
                  causes(b, id, (d) => fixed(id) || gone.some((c) => room(c) === room(d))),
                ),
          );
        if (!fixed(v)) return;
        const here = (c) => room(c) === room(b.left.get(v)[0]),
          mate = ids.find((id) => id !== v && fixed(id) && here(b.left.get(id)[0]));
        const could = ids.filter((id) => id !== v && b.left.get(id).some(here));
        if (could.length === 1)
          yield () =>
            cut(b, could[0], here, text, () => [
              ...causes(b, v, () => true),
              ...ids
                .filter((id) => id !== v && id !== could[0])
                .flatMap((id) => causes(b, id, here)),
            ]);
        if (mate)
          for (const id of ids)
            if (id !== v && id !== mate)
              yield () =>
                cut(
                  b,
                  id,
                  (c) => !here(c),
                  text,
                  () => [v, mate].flatMap((x) => causes(b, x, () => true)),
                );
      },
    ];
    const open = ids.filter((id) => !Number.isInteger(s.placements[id]));
    // Runs the rules until somebody has no square, or one square, or nothing changes.
    const run = (b, goal) => {
      for (let again = true; again;) {
        again = false;
        for (const rule of RULES) {
          for (const attempt of rule(b)) {
            const step = attempt();
            if (!step) continue;
            again = true;
            if (goal(step)) return step;
          }
          if (again) break;
        }
      }
      return null;
    };
    // Only the steps that the last one stands on, oldest first; `outer` collects those told before.
    const chain = (last, outer) => {
      const all = new Set();
      const add = (step) => {
        if (all.has(step)) return;
        if (outer && known.has(step)) return void outer.add(step);
        for (const f of step.from) add(f);
        all.add(step);
      };
      add(last);
      return [...all].sort((x, y) => x.order - y.order);
    };
    // `seen` holds the squares that the story so far has left, so no list rests on an untold step.
    // In short, only the first supposition is played out; the others are named as such.
    const tell = (steps, seen = new Map(fresh), short = false) => {
      let played = false;
      return steps
        .map(({ id, text, gone, trial }, i) => {
          const who = name(id),
            now = seen.get(id).filter((c) => !gone.includes(c)),
            told = trial
              ? short && played
                ? `\nIf ${who} stands at ${squares(gone)}, somebody is left without a square as well. `
                : `\nSuppose ${who} stands at ${squares(gone)}. ${tell(trial, new Map(seen).set(id, gone))} So ${who} is not at ${squares(gone)}. `
              : steps[i - 1]?.text === text
                ? ''
                : `\n${text} `;
          played ||= !!trial;
          seen.set(id, now);
          if (now.length < 5)
            return `${told}That leaves ${who} ${now.length > 1 ? 'only ' : ''}${squares(now) || 'no square'}. `;
          return trial
            ? told
            : gone.length > 4
              ? `${told}That takes ${gone.length} squares from ${who}. `
              : `${told}That rules out ${squares(gone).replace(' or ', ' and ')} for ${who}. `;
        })
        .join('')
        .trim();
    };
    const chainSize = (outer) => {
      const all = new Set();
      for (const step of outer) for (const x of chain(step)) all.add(x);
      return tell([...all].sort((x, y) => x.order - y.order)).length;
    };
    const answer = (step) => {
      const steps = chain(step),
        first = 'Start with the squares that each person’s own clues leave open.\n',
        whole = first + tell(steps),
        // A reason that fills the screen helps nobody.
        story = whole.length < 1200 ? whole : first + tell(steps, undefined, true);
      if (!step.after.length)
        return conflict(
          `With your placements, ${name(step.id)} ${open.includes(step.id) ? 'has no square left' : 'cannot stand there'}. ${story}\nRevisit an earlier placement.`,
          [],
        );
      return {
        rule: steps.some((x) => x.trial) ? 'Try it and see' : 'One thing leads to another',
        message: `${story}\nSo ${name(step.id)} stands at ${squares(step.after)}.`,
        cells: step.after.slice(),
        person: step.id,
      };
    };
    const settled = (step) => step.after.length < (open.includes(step.id) ? 2 : 1);
    for (;;) {
      // Everybody settled so far, or the first contradiction: the shortest story is told.
      const found = [];
      const broken = run(start, (step) => {
        if (step.after.length && settled(step)) found.push(step);
        return !step.after.length;
      });
      if (broken) return answer(broken);
      if (found.length)
        return found.map(answer).reduce((a, b) => (b.message.length < a.message.length ? b : a));
      // Nothing follows directly: suppose each square in turn, and see who is left without one.
      const wrong = new Map(open.map((id) => [id, []]));
      for (const id of open)
        for (const c of start.left.get(id)) {
          if (performance.now() > until) return null;
          const b = branch(start),
            guess = { id, text: '', gone: [], after: [c], from: [], order: 0 };
          b.why.set(id, new Map(C.range(n * n).flatMap((d) => (d === c ? [] : [[d, guess]]))));
          b.left.set(id, [c]);
          const dead = run(b, (step) => !step.after.length);
          if (!dead) continue;
          const outer = new Set(),
            steps = chain(dead, outer).filter((x) => x !== guess),
            size = tell(steps, new Map(start.left).set(id, [c])).length + chainSize(outer);
          wrong.get(id).push({ c, outer, steps, size });
        }
      const tries = [...wrong].filter(([, list]) => list.length);
      if (!tries.length) return null;
      // No square takes precedence over one square. Among ties tell the shortest story.
      const remaining = ([id, list]) => start.left.get(id).length - list.length,
        total = ([, list]) => list.reduce((sum, x) => sum + x.size, 0),
        best = tries
          .filter((entry) => remaining(entry) <= 1)
          .sort((a, b) => remaining(a) - remaining(b) || total(a) - total(b))[0];
      for (const [id, list] of best ? [best] : tries) {
        // Every square ruled out: say so, instead of offering the last one.
        const none = list.length === start.left.get(id).length;
        for (const { c, outer, steps } of list) {
          const step = cut(
            start,
            id,
            (d) => d !== c,
            '',
            () => [...outer],
          );
          step.trial = steps;
          if (none ? !step.after.length : settled(step)) return answer(step);
        }
      }
    }
  }
  // Signal paths once the edges and neighbours force nothing more: suppose a way to turn one tile,
  // and show which tile then has no way left, or which tiles are cut off from the rest.
  function networkAhead(p, s, until) {
    const n = p.size,
      all = C.range(n * n),
      turned = (mask, k) => ((mask << k) | (mask >> (4 - k))) & 15,
      sides = (mask) =>
        series(['north', 'east', 'south', 'west'].filter((_, d) => mask & (1 << d))),
      beside = all.map((i) => [
        i - n,
        i % n < n - 1 ? i + 1 : -1,
        i + n < n * n ? i + n : -1,
        i % n ? i - 1 : -1,
      ]),
      now = all.map((i) => turned(p.tiles[i], s.rotations[i])),
      // Is a side open in some way that is left, and shut in some other?
      open = (list, d) => list.some((m) => m & (1 << d)),
      shut = (list, d) => list.some((m) => !(m & (1 << d)));
    // Takes away what a neighbour rules out, nearest first, until a tile has no way left.
    const settle = (ways, queue, told) => {
      for (const from of queue)
        for (let d = 0; d < 4; d++) {
          const j = beside[from][d],
            back = (d + 2) % 4;
          if (j < 0) continue;
          const next = ways[j].filter((m) => (m & (1 << back) ? open : shut)(ways[from], d));
          if (next.length === ways[j].length) continue;
          ways[j] = next;
          told.push({ tile: j, from, next, joined: open(ways[from], d) });
          if (!next.length) return;
          queue.push(j);
        }
    };
    const cutOff = (ways) => {
      const seen = new Set([p.source]);
      for (const i of seen)
        for (let d = 0; d < 4; d++) {
          const j = beside[i][d];
          if (j >= 0 && open(ways[i], d) && open(ways[j], (d + 2) % 4)) seen.add(j);
        }
      return all.filter((i) => !seen.has(i));
    };
    // The steps behind the end of a supposition, oldest first.
    const behind = (ways, told, apart) => {
      const used = new Set(),
        need = (tile, before) =>
          told.forEach((step, k) => {
            if (k >= before || step.tile !== tile || used.has(k)) return;
            used.add(k);
            need(step.from, k);
          });
      if (apart.length)
        for (const i of apart)
          for (let d = 0; d < 4; d++) {
            const j = beside[i][d];
            if (j >= 0 && !apart.includes(j)) need(open(ways[i], d) ? j : i, told.length);
          }
      else need(told.at(-1).tile, told.length);
      return [...used].sort((a, b) => a - b).map((k) => told[k]);
    };
    const suppose = (ways, tile, mask) => {
      const trial = ways.slice(),
        told = [];
      trial[tile] = [mask];
      settle(trial, [tile], told);
      const stuck = told.length && !told.at(-1).next.length,
        apart = stuck ? [] : cutOff(trial);
      if (!stuck && !apart.length) return null;
      const lines = behind(trial, told, apart).map(({ tile: j, from, next, joined }) => {
        const said = `${at(j, n)} ${joined ? 'has to' : 'cannot'} connect to ${at(from, n)}`;
        return next.length > 1
          ? said
          : next.length
            ? `${said}, so it connects ${sides(next[0])}`
            : `${said}, and no way to turn it is left`;
      });
      if (apart.length) {
        const list = (tiles) => series(tiles.map((x) => at(x, n)));
        lines.push(
          apart.length * 2 > all.length
            ? `The source then reaches only ${list(all.filter((x) => !apart.includes(x)))}`
            : `${list(apart)} ${apart.length > 1 ? 'are' : 'is'} cut off from the source`,
        );
      }
      return `Suppose ${at(tile, n)} connects ${sides(mask)}. ${lines.join('. ')}.`;
    };
    const ways = all.map((i) =>
      (p.locked.includes(i)
        ? [now[i]]
        : [...new Set([0, 1, 2, 3].map((k) => turned(p.tiles[i], k)))]
      ).filter((m) => beside[i].every((j, d) => j >= 0 || !(m & (1 << d)))),
    );
    settle(ways, all.slice(), []);
    const answer = (tile, story) => ({
      rule: 'Try it and see',
      message: `${[...earlier, ...story].join('\n')}\nSo ${at(tile, n)} connects ${sides(ways[tile][0])}.`,
      cells: [tile],
      requiredMask: ways[tile][0],
    });
    // What the player cannot see on the board but a later proof stands on.
    const earlier = [];
    for (;;) {
      const found = [];
      for (const i of all) {
        if (ways[i].length < 2) continue;
        if (performance.now() > until) return null;
        const wrong = ways[i].map((m) => suppose(ways, i, m)),
          left = ways[i].filter((_, k) => !wrong[k]),
          stories = wrong.filter(Boolean).sort((a, b) => a.length - b.length);
        if (stories.length) found.push({ i, left, stories, size: stories.join('').length });
      }
      if (!found.length) return null;
      const best = found
        .filter((x) => x.left.length === 1 && x.left[0] !== now[x.i])
        .sort((a, b) => a.size - b.size)[0];
      if (best) {
        const count = ways[best.i].length;
        ways[best.i] = best.left;
        return answer(best.i, [
          `The edges and the neighbours leave ${at(best.i, n)} ${count} ways to turn.`,
          ...best.stories,
        ]);
      }
      const before = ways.slice(),
        told = [];
      for (const { i, left } of found) ways[i] = left;
      settle(
        ways,
        found.map((x) => x.i),
        told,
      );
      const last = told.find((x) => x.next.length === 1 && x.next[0] !== now[x.tile]),
        known = ways.slice();
      // The answer's own tile as it stood just before the last step.
      if (last)
        known[last.tile] =
          told.slice(0, told.indexOf(last)).findLast((x) => x.tile === last.tile)?.next ||
          found.find((x) => x.i === last.tile)?.left ||
          before[last.tile];
      const fewer = all.filter((i) => known[i].length < before[i].length),
        right = fewer.filter((i) => known[i].length === 1 && known[i][0] === now[i]);
      if (right.length)
        earlier.push(
          `${series(right.map((i) => at(i, n)))} ${right.length > 1 ? 'are' : 'is'} turned the right way already: any other way fails when you try it.`,
        );
      for (const i of fewer)
        if (!right.includes(i))
          earlier.push(
            `${at(i, n)} connects ${known[i].length > 1 ? 'either ' : ''}${known[i].map(sides).join(', or ')}: the other ways fail when you try them.`,
          );
      if (last)
        return answer(last.tile, [
          `${at(last.tile, n)} ${last.joined ? 'has to' : 'cannot'} connect to ${at(last.from, n)}, and that leaves one way to turn it.`,
        ]);
    }
  }
  // Tidal Bridges once counting one island forces nothing more: what the counts, the crossings and
  // the one network leave open for every route, and then a supposition that breaks one of them.
  function bridgesAhead(p, s, until) {
    const g = C.bridges.graph(p),
      isle = (i) => C.bridges.coordinate(p, i),
      route = (e) => `${isle(g.edges[e].a)} to ${isle(g.edges[e].b)}`,
      routes = C.range(g.edges.length),
      // The fewest and the most bridges that each route can still have, and the step behind each.
      start = {
        min: s.cells.slice(),
        max: routes.map(() => 2),
        why: { min: [], max: [] },
      },
      copy = (b) => ({
        min: b.min.slice(),
        max: b.max.slice(),
        why: { min: b.why.min.slice(), max: b.why.max.slice() },
      });
    let order = 0;
    // `from` lists the [end, route] pairs that a step stands on.
    const note = (b, text, from) => ({
        text,
        order: (order += 1),
        from: from.map(([end, e]) => b.why[end][e]).filter(Boolean),
      }),
      move = (b, end, e, value, text, from) => {
        const step = note(b, text, from);
        b[end][e] = value;
        b.why[end][e] = step;
        return step;
      };
    // Runs the rules until one breaks (that step comes back) or `enough` likes a step.
    const run = (b, enough = () => false) => {
      for (let again = true; again;) {
        again = false;
        for (const e of routes)
          for (const k of b.min[e] ? g.crosses[e] : []) {
            if (!b.max[k]) continue;
            if (b.min[k])
              return note(b, `The routes ${route(e)} and ${route(k)} would cross`, [
                ['min', e],
                ['min', k],
              ]);
            const step = move(b, 'max', k, 0, `A bridge from ${route(e)} blocks ${route(k)}`, [
              ['min', e],
            ]);
            again = true;
            if (enough(step, k)) return null;
          }
        for (const [i, { count }] of p.islands.entries()) {
          const mine = g.incident[i],
            total = (end, but) => mine.reduce((sum, k) => sum + (k === but ? 0 : b[end][k]), 0),
            others = (end, but) => mine.filter((k) => k !== but).map((k) => [end, k]);
          if (total('max') < count)
            return note(b, `${isle(i)} cannot reach its ${count}`, others('max'));
          if (total('min') > count)
            return note(b, `${isle(i)} gets more than its ${count}`, others('min'));
          for (const e of mine) {
            const least = count - total('max', e),
              most = count - total('min', e),
              steps = [];
            if (least > b.min[e])
              steps.push(
                move(
                  b,
                  'min',
                  e,
                  least,
                  `${isle(i)} needs ${least > 1 ? '2 bridges' : 'a bridge'} on ${route(e)} to reach its ${count}`,
                  others('max', e),
                ),
              );
            if (most < b.max[e])
              steps.push(
                move(
                  b,
                  'max',
                  e,
                  most,
                  `${isle(i)} has ${most ? 'room for only 1 bridge' : 'no room for a bridge'} on ${route(e)}`,
                  others('min', e),
                ),
              );
            again ||= steps.length > 0;
            if (steps.some((step) => enough(step, e))) return null;
          }
        }
      }
      const reached = new Set([0]);
      for (const i of reached)
        for (const e of g.incident[i])
          if (b.max[e]) reached.add(g.edges[e].a === i ? g.edges[e].b : g.edges[e].a);
      const all = C.range(p.islands.length),
        apart = all.filter((i) => !reached.has(i));
      if (!apart.length) return null;
      const few = apart.length * 2 > all.length ? all.filter((i) => reached.has(i)) : apart;
      return note(
        b,
        `${series(few.map(isle))} ${few.length > 1 ? 'are' : 'is'} cut off from the others`,
        routes
          .filter((e) => reached.has(g.edges[e].a) !== reached.has(g.edges[e].b))
          .map((e) => ['max', e]),
      );
    };
    // The steps behind the last one, oldest first; without those that are `known`.
    const behind = (last, known = new Set()) => {
      const steps = new Set(),
        add = (step) => {
          if (steps.has(step) || known.has(step)) return;
          step.from.forEach(add);
          steps.add(step);
        };
      add(last);
      return [...steps].sort((x, y) => x.order - y.order);
    };
    const tell = (steps) => steps.map((x) => `${x.text}.`).join(' ');
    const answer = (step, e) => {
      const steps = behind(step);
      return {
        rule: steps.some((x) => x.tried) ? 'Try it and see' : 'One thing leads to another',
        message: `${tell(steps).trim()}\nSo ${route(e)} has ${start.min[e] > 1 ? '2 bridges' : 'at least 1 bridge'}.`,
        route: e,
        atLeast: start.min[e],
      };
    };
    let found = null;
    const broken = run(start, (step, e) => {
      if (start.min[e] > s.cells[e] && start.min[e] <= start.max[e]) found ||= [step, e];
      return found;
    });
    if (broken)
      return {
        rule: 'Revisit a bridge',
        message: `Your bridges leave no way to finish. ${tell(behind(broken))} Take back one that is in the way.`,
      };
    if (found) return answer(...found);
    // Nothing more has to be there: suppose that a route gets no more, and see what breaks.
    const known = new Set([...start.why.min, ...start.why.max].filter(Boolean)),
      tries = [];
    for (const e of routes) {
      if (start.min[e] === start.max[e]) continue;
      if (performance.now() > until) return null;
      const b = copy(start);
      b.max[e] = b.min[e];
      b.why.max[e] = null;
      const last = run(b);
      if (!last) continue;
      const steps = behind(last, known);
      tries.push({
        e,
        text: `\nSuppose ${route(e)} has ${b.min[e] ? 'only 1 bridge' : 'no bridge'}. ${steps.map((x) => x.text).join('. ')}`,
        order: (order += 1),
        from: steps.flatMap((x) => x.from).filter((x) => known.has(x)),
        tried: true,
      });
    }
    if (!tries.length) return null;
    const [best] = tries.sort((x, y) => x.text.length - y.text.length);
    start.min[best.e] += 1;
    return answer(best, best.e);
  }
  // Sudoku and Futoshiki: the numbers each open square can still hold.
  function latinBoard(p, s) {
    const n = p.size,
      groups = C.groups(p),
      // Futoshiki chains: a cell below k others cannot hold the top k values (and vice versa).
      pairs = (p.inequalities || []).map((q) => (q.op === '<' ? [q.a, q.b] : [q.b, q.a])),
      // Memoised so a dense draft stays linear; a contradictory cycle just stops early.
      memo = [new Map(), new Map()],
      bound = (i, dir, seen = new Set()) => {
        if (s.cells[i]) return s.cells[i];
        const known = memo[+(dir > 0)];
        if (known.has(i)) return known.get(i);
        if (seen.has(i)) return dir > 0 ? n : 1;
        seen.add(i);
        let v = dir > 0 ? n : 1;
        for (const [lo, hi] of pairs)
          if (dir > 0 && lo === i) v = Math.min(v, bound(hi, dir, seen) - 1);
          else if (dir < 0 && hi === i) v = Math.max(v, bound(lo, dir, seen) + 1);
        seen.delete(i);
        known.set(i, v);
        return v;
      },
      seen = s.cells.map(() => new Set());
    for (const group of groups)
      for (const i of group) if (!s.cells[i]) for (const j of group) seen[i].add(s.cells[j]);
    const candidates = s.cells.map((x, i) => {
      if (x) return [];
      const low = bound(i, -1),
        high = bound(i, 1),
        fits = [];
      for (let v = Math.max(low, 1); v <= Math.min(high, n); v++) if (!seen[i].has(v)) fits.push(v);
      return fits;
    });
    return { groups, candidates };
  }
  function groupName(p, group) {
    const n = p.size;
    return group[1] - group[0] === 1 && group.at(-1) - group[0] === n - 1
      ? { kind: 'row', name: `row ${Math.floor(group[0] / n) + 1}` }
      : group[1] - group[0] === n
        ? { kind: 'column', name: `column ${String.fromCharCode(65 + (group[0] % n))}` }
        : { kind: 'box', name: `the box at ${at(group[0], n)}` };
  }
  // One picture-logic line: how many arrangements fit it and which open squares they agree on.
  // Remembered, because a trial changes a few lines and leaves the others as they were.
  const lineMemo = new Map();
  function lineFacts(n, clues, line) {
    const key = clues + ':' + line;
    if (!lineMemo.has(key)) {
      const fits = C.nonogramPatterns(n, clues).filter((v) =>
        v.every((x, k) => line[k] === -1 || line[k] === x),
      );
      if (lineMemo.size > 5000) lineMemo.clear();
      lineMemo.set(key, {
        count: fits.length,
        forced: line.flatMap((v, k) =>
          v === -1 && fits.length && fits.every((x) => x[k] === fits[0][k])
            ? [[k, fits[0][k]]]
            : [],
        ),
      });
    }
    return lineMemo.get(key);
  }
  // Every step the current board forces, in the order Hint offers them; a conflict ends the list.
  function* steps(p, s) {
    const named = ({ message, cells }) =>
      p.type === 'lightup'
        ? message.replace(/^This wall/, `The wall at ${at(cells[0], p.size)}`)
        : message;
    const result = (rule, message, cell, value, forced = [cell]) => {
      // Lantern claims can force several neighbours; validate them together on a copy.
      const issue =
        p.type === 'lightup' &&
        C.registry.lightup.validate(p, {
          cells: s.cells.map((v, i) => (forced.includes(i) ? value : v)),
        })[0];
      return issue
        ? conflict(`With your marks: ${named(issue)}`, issue.cells)
        : { rule, message, cells: [cell], value };
    };
    if (p.type === 'bridges') return yield C.bridges.deduction(p, s);
    if (p.type === 'aquarium') return yield aquariumDeduction(p, s);
    const networkHint = root.AlibiCuratedNetworkHints?.hint;
    if (p.type === 'network' && networkHint) {
      const guidance = networkHint(p, s);
      if (guidance) return yield guidance;
    }
    const n = p.size,
      issues = p.type === 'tents' ? tentConflicts(p, s) : C.registry[p.type].validate(p, s);
    if (issues.length) return yield conflict(named(issues[0]), issues[0].cells || []);
    if (p.type === 'trail') return yield* trailSteps(p, s);
    if (p.type === 'scene') return yield sceneDeduction(p, s);
    if (p.type === 'dossier') return yield dossierDeduction(p, s);
    if (p.type === 'witness') return yield witnessDeduction(p) || null;
    if (['sudoku', 'futoshiki'].includes(p.type)) {
      const { groups, candidates } = latinBoard(p, s),
        rules = `row, column${p.type === 'sudoku' ? ', box' : ', inequality chain'}`;
      for (let i = 0; i < n * n; i++) {
        if (s.cells[i]) continue;
        const possible = candidates[i];
        if (!possible.length)
          return yield conflict(`No number fits ${at(i, n)} with your ${rules} and marks.`, [i]);
        if (possible.length === 1)
          yield result(
            'Only one number fits',
            `Only ${possible[0]} fits ${at(i, n)} with your ${rules} and current marks.`,
            i,
            possible[0],
          );
      }
      // Hidden single: a number missing from a line or box with exactly one open place for it.
      for (const group of groups) {
        const { name, kind } = groupName(p, group),
          others =
            p.type === 'futoshiki'
              ? `${kind === 'row' ? 'column' : 'row'} or inequality chain`
              : ['row', 'column', 'box'].filter((k) => k !== kind).join(' or ');
        for (let v = 1; v <= n; v++) {
          if (group.some((i) => s.cells[i] === v)) continue;
          const places = group.filter((i) => candidates[i].includes(v));
          if (!places.length) return yield conflict(`${v} has no place left in ${name}.`, group);
          if (places.length === 1)
            yield result(
              'Only one place for a number',
              `${name[0].toUpperCase() + name.slice(1)} still needs a ${v}. Every other open square there is ruled out by its ${others}, so it goes in ${at(places[0], n)}.`,
              places[0],
              v,
            );
        }
      }
    }
    if (p.type === 'binary') {
      const open = (i) => s.cells[i] < 0,
        // Neither symbol completes, overfills or triples a line here: nothing to try.
        quiet = (i) =>
          [
            [i % n, 1],
            [Math.floor(i / n), n],
          ].every(([k, step]) => {
            const line = C.range(n).map((j) => s.cells[i + (j - k) * step]);
            return (
              line.filter((v) => v < 0).length > 1 &&
              [0, 1].every(
                (v) =>
                  line.filter((x) => x === v).length < n / 2 &&
                  ![k - 2, k - 1, k].some((a) =>
                    [a, a + 1, a + 2].every((x) => x === k || line[x] === v),
                  ),
              )
            );
          }),
        sets = [
          ...C.range(n * n)
            .filter((i) => open(i) && !quiet(i))
            .map((i) => [i]),
          ...C.groups(p)
            .map((group) => group.filter(open))
            .filter((cells) => cells.length === 2),
        ];
      for (const cells of sets) {
        const trials = [],
          allowed = [];
        for (let mask = 0; mask < 1 << cells.length; mask++) {
          const next = s.cells.slice();
          cells.forEach((i, k) => (next[i] = (mask >> k) & 1));
          const issues = C.registry.binary.validate(p, { cells: next });
          trials.push(issues);
          if (!issues.length) allowed.push(mask);
        }
        const why = (issues) => [...new Set(issues.flat().map((issue) => issue.message))].join(' ');
        if (!allowed.length)
          return yield conflict(
            (cells.length === 1
              ? `${at(cells[0], n)} can be neither a sun nor a moon.`
              : `${at(cells[0], n)} and ${at(cells[1], n)} are the last open squares of their line, and no pair fits.`) +
              ` ${why(trials)} Check your marks.`,
            cells,
          );
        for (let k = 0; k < cells.length; k++) {
          const value = (allowed[0] >> k) & 1;
          if (allowed.some((mask) => ((mask >> k) & 1) !== value)) continue;
          const reason = why(trials.filter((_, mask) => ((mask >> k) & 1) !== value));
          yield result(
            cells.length === 1 ? 'Only one symbol fits' : 'Compare two squares',
            `${at(cells[k], n)} is a ${value ? 'moon' : 'sun'}: ${reason}`,
            cells[k],
            value,
          );
        }
      }
    }
    if (p.type === 'tents') {
      const sites = C.range(n * n).filter((i) => !p.trees.includes(i)),
        tents = sites.filter((i) => s.cells[i] === 1);
      for (const i of sites) {
        if (s.cells[i] !== -1) continue;
        const beside = X.adj(i, n).some((j) => p.trees.includes(j));
        if (!beside || tents.some((j) => X.near(i, j, n)))
          yield result(
            beside ? 'Tent spacing' : 'No tree',
            `${at(i, n)} ${beside ? 'touches a tent. Diagonals count' : 'has no tree on a side'}. Cross it.`,
            i,
            0,
          );
      }
      for (let axis = 0; axis < 2; axis++)
        for (let line = 0; line < n; line++) {
          const cells = sites.filter((i) => (axis ? i % n : Math.floor(i / n)) === line),
            unknown = cells.filter((i) => s.cells[i] === -1),
            remaining =
              (axis ? p.colTargets : p.rowTargets)[line] -
              cells.filter((i) => s.cells[i] === 1).length,
            label = lineName(axis, line);
          if (!unknown.length) continue;
          if (remaining === 0 || remaining === unknown.length) {
            const value = remaining ? 1 : 0;
            if (value) {
              const issue = tentConflicts(p, {
                cells: s.cells.map((v, i) => (unknown.includes(i) ? 1 : v)),
              })[0];
              if (issue)
                return yield conflict(
                  `${label} needs a tent on every open square it has left. ${issue.message}`,
                  cells,
                );
            }
            yield result(
              value ? 'Complete line' : 'Line full',
              `${label} ${value ? 'needs all open sites. Place one at' : 'quota is met. Cross out'} ${at(unknown[0], n)}.`,
              unknown[0],
              value,
            );
          }
        }
    }
    if (p.type === 'lightup') {
      const lit = X.litCells(p, s),
        white = C.range(n * n).filter((i) => p.walls[i] === -2);
      for (const i of white)
        if (s.cells[i] === -1 && lit.has(i))
          yield result(
            'No facing lanterns',
            `${at(i, n)} faces a lantern with no wall between. Cross it.`,
            i,
            0,
          );
      for (let i = 0; i < n * n; i++) {
        if (p.walls[i] < 0) continue;
        const neighbours = X.adj(i, n).filter((j) => p.walls[j] === -2),
          placed = neighbours.filter((j) => s.cells[j] === 1).length,
          unknown = neighbours.filter((j) => s.cells[j] === -1),
          remaining = p.walls[i] - placed;
        if (!unknown.length) continue;
        if (remaining === 0 || remaining === unknown.length) {
          const value = remaining ? 1 : 0;
          yield result(
            value ? 'Fill the remaining neighbours' : 'This wall has enough lanterns',
            `The wall at ${at(i, n)} ${value ? 'needs all unmarked neighbours. Place a lantern at' : 'has enough lanterns. Cross out'} ${at(unknown[0], n)}.`,
            unknown[0],
            value,
            unknown,
          );
        }
      }
      for (const i of white) {
        if (lit.has(i)) continue;
        const sources = [i, ...X.visible(p, i)].filter((j) => s.cells[j] === -1 && !lit.has(j));
        if (!sources.length)
          return yield conflict(`With your marks, nothing can light ${at(i, n)} any more.`, [i]);
        if (sources.length === 1)
          yield result(
            'Only one way to light this square',
            `Only ${at(sources[0], n)} can light ${at(i, n)} with your marks. Place a lantern there.`,
            sources[0],
            1,
          );
      }
    }
    if (p.type === 'nonogram') {
      for (let axis = 0; axis < 2; axis++)
        for (let line = 0; line < n; line++) {
          const cells = C.range(n).map((k) => (axis ? k * n + line : line * n + k)),
            clues = (axis ? p.colClues : p.rowClues)[line],
            { count, forced } = lineFacts(
              n,
              clues,
              cells.map((i) => s.cells[i]),
            );
          for (const [k, value] of forced)
            yield result(
              value ? 'Where the runs overlap' : 'A gap in every arrangement',
              `${lineName(axis, line)} clues ${clues.join(', ')}: all ${count} arrangements fitting your marks ${value ? 'fill' : 'leave empty'} ${at(cells[k], n)}. ${value ? 'Fill it.' : 'Mark it with a cross.'}`,
              cells[k],
              value,
            );
        }
    }
  }
  function deduction(p, s) {
    for (const step of steps(p, s)) return step;
    return null;
  }
  const series = (words, last = 'and') =>
    words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}`;
  // Sudoku and Futoshiki: a number that fits only where two lines or boxes cross, or two squares
  // that share the same two numbers, rule it out elsewhere. Returns the step this leaves over.
  function narrow(p, s) {
    const n = p.size,
      { groups, candidates } = latinBoard(p, s),
      cut = new Map(),
      cap = (t) => t[0].toUpperCase() + t.slice(1),
      list = (cells) => series(cells.map((i) => at(i, n))),
      drop = (cells, values, why) => {
        for (const i of cells)
          for (const v of values)
            if (candidates[i].includes(v) && !cut.has(i * 32 + v)) cut.set(i * 32 + v, why);
      };
    for (const g of groups) {
      const { name } = groupName(p, g),
        open = g.filter((i) => candidates[i].length);
      for (let v = 1; v <= n; v++) {
        const places = open.filter((i) => candidates[i].includes(v));
        if (places.length < 2) continue;
        for (const h of groups)
          if (h !== g && places.every((i) => h.includes(i)))
            drop(
              h.filter((i) => !g.includes(i)),
              [v],
              `In ${name}, ${v} fits only at ${list(places)}, so it goes nowhere else in ${groupName(p, h).name}.`,
            );
        for (let w = v + 1; w <= n; w++)
          if (
            places.length === 2 &&
            places.every((i) => candidates[i].includes(w)) &&
            open.filter((i) => candidates[i].includes(w)).length === 2
          )
            drop(
              places,
              C.range(n + 1).filter((x) => x !== v && x !== w),
              `In ${name}, ${v} and ${w} fit only at ${list(places)}, so those two squares hold nothing else.`,
            );
      }
      for (const [k, i] of open.entries())
        for (const j of open.slice(k + 1))
          if (candidates[i].length === 2 && C.equal(candidates[i], candidates[j]))
            drop(
              open.filter((c) => c !== i && c !== j),
              candidates[i],
              `${list([i, j])} are ${series(candidates[i])} in some order, so no other square in ${name} is either.`,
            );
    }
    let best = null;
    const offer = (cell, value, gone, end) => {
      const why = [...new Set(gone.map((key) => cut.get(key)).filter(Boolean))];
      if (why.length && (!best || why.length < best.why.length)) best = { cell, value, why, end };
    };
    for (const [i, all] of candidates.entries()) {
      const left = all.filter((v) => !cut.has(i * 32 + v));
      if (left.length === 1)
        offer(
          i,
          left[0],
          all.map((v) => i * 32 + v),
          `That leaves only ${left[0]} for ${at(i, n)}.`,
        );
    }
    for (const g of groups)
      for (let v = 1; v <= n; v++) {
        const all = g.filter((i) => candidates[i].includes(v)),
          left = all.filter((i) => !cut.has(i * 32 + v));
        if (left.length === 1)
          offer(
            left[0],
            v,
            all.map((i) => i * 32 + v),
            `That leaves only ${at(left[0], n)} for the ${v} in ${groupName(p, g).name}.`,
          );
      }
    return (
      best && {
        rule: 'Narrow the choices',
        message: `${best.why.join(' ')} ${cap(best.end)}`,
        cells: [best.cell],
        value: best.value,
      }
    );
  }
  // How a move reads inside a sentence.
  function moveText(p, cell, value) {
    const words = {
      binary: ['is a sun', 'is a moon'],
      lightup: ['has no lantern', 'has a lantern'],
      tents: ['has no tent', 'has a tent'],
      nonogram: ['is empty', 'is filled'],
    }[p.type];
    return `${at(cell, p.size)} ${words ? words[value] : 'is ' + value}`;
  }
  // The open choices worth testing: [cell, value] pairs of which exactly one is right.
  function choices(p, s, most) {
    const n = p.size,
      sets = [],
      add = (options, text) =>
        options.length > 1 && options.length <= most && sets.push({ options, text });
    if (['sudoku', 'futoshiki'].includes(p.type)) {
      const { groups, candidates } = latinBoard(p, s);
      for (const [i, values] of candidates.entries())
        add(
          values.map((v) => [i, v]),
          `${at(i, n)} can only be ${series(values, 'or')}.`,
        );
      for (const g of groups)
        for (let v = 1; v <= n; v++) {
          const places = g.filter((i) => candidates[i].includes(v));
          add(
            places.map((i) => [i, v]),
            `The ${v} in ${groupName(p, g).name} can only go at ${series(
              places.map((i) => at(i, n)),
              'or',
            )}.`,
          );
        }
    } else if (p.type === 'trail') {
      const walk = trailSteps(p, s);
      let last = walk.next();
      while (!last.done) last = walk.next();
      const spots = [...(last.value || [])];
      for (const [m, cells] of spots)
        add(
          cells.map((i) => [i, m]),
          `${m} can only be at ${series(
            cells.map((i) => at(i, n)),
            'or',
          )}.`,
        );
      for (const i of C.range(n * n)) {
        const fits = spots.filter(([, cells]) => cells.includes(i)).map(([m]) => m);
        add(
          fits.map((m) => [i, m]),
          `Only ${series(fits, 'or')} can reach ${at(i, n)}.`,
        );
      }
    } else
      for (const [i, v] of s.cells.entries())
        if (
          v === -1 &&
          !(p.type === 'lightup' && p.walls[i] !== -2) &&
          !(p.type === 'tents' && p.trees.includes(i))
        )
          add(
            [0, 1].map((value) => [i, value]),
            '',
          );
    return sets;
  }
  // When no single step is forced: try each choice on a copy and follow the forced steps. A choice
  // that ends in a broken rule is out. All trials advance together, so the shortest proof wins.
  function lookAhead(p, s, until) {
    const advance = (cells) => {
        const found = [];
        for (const h of steps(p, { cells })) {
          if (/^Revisit/.test(h.rule)) return { end: h.message };
          found.push(h);
        }
        return { found };
      },
      play = (moves) => {
        const cells = s.cells.slice();
        for (const [i, v] of moves) cells[i] = v;
        return cells;
      };
    const follow = (t) => {
      const { end, found = [] } = advance(play(t.moves)),
        fresh = found.filter((h) => !t.seen.has(h.cells[0]) && t.seen.add(h.cells[0]));
      if (end) t.end = end;
      t.over = !fresh.length;
      for (const h of fresh) t.moves.push([h.cells[0], h.value]);
    };
    // Only number puzzles can add new choices when the limit grows.
    const limits = ['sudoku', 'futoshiki', 'trail'].includes(p.type) ? [2, 3, 16] : [2];
    for (const most of limits) {
      const sets = choices(p, s, most),
        trials = new Map();
      for (const set of sets)
        set.trials = set.options.map(([i, v]) => {
          const key = i * 1e3 + v;
          if (!trials.has(key)) trials.set(key, { moves: [[i, v]], seen: new Set([i]) });
          return trials.get(key);
        });
      for (let left = LOOK_AHEAD, busy = true; busy && left > 0;) {
        busy = false;
        for (const t of trials.values()) {
          if (t.over || --left < 0) continue;
          if (performance.now() > until) return null;
          follow(t);
          busy ||= !t.over;
        }
        const done = sets.filter((set) => set.trials.filter((t) => !t.end).length < 2);
        if (!done.length) continue;
        const dead = done.find((set) => set.trials.every((t) => t.end)),
          proofs = (dead ? [dead] : done.slice(0, 6)).map((set) => {
            const wrong = set.trials.filter((t) => t.end);
            for (const t of wrong) t.proof ||= shorten(t, advance, play);
            return { set, wrong, size: wrong.reduce((sum, t) => sum + t.proof.moves.length, 0) };
          }),
          { set, wrong } = proofs.sort((a, b) => a.size - b.size)[0],
          right = set.trials.findIndex((t) => !t.end);
        // The choice left over has to hold up too, or the board was wrong before it.
        if (right >= 0) {
          const t = set.trials[right];
          while (!t.over) follow(t);
          if (t.end) wrong.push({ proof: shorten(t, advance, play) });
        }
        const story = wrong
          .slice(0, wrong.length > 3 ? 2 : 3)
          .map(({ proof: { moves, end } }) => {
            const [first, ...rest] = moves.map(([i, v]) => moveText(p, i, v));
            return `Suppose ${first}.${rest.length ? ` Then ${series(rest)}.` : ''} That breaks a rule: ${end.replace(/^With your marks[:,] | Check your marks\.$/g, '')}`;
          })
          .concat(wrong.length > 3 ? 'Each of the others breaks a rule too.' : [])
          .join(' ');
        if (wrong.length === set.trials.length)
          return conflict(
            `${set.text ? set.text + ' ' : ''}Nothing works here, so an earlier entry is wrong. ${story}`,
            [set.options[0][0]],
          );
        const [cell, value] = set.options[right];
        return {
          rule: 'Try it and see',
          message: `${set.text ? set.text + ' ' : ''}${story} So ${moveText(p, cell, value)}.`,
          cells: [cell],
          value,
        };
      }
    }
    return null;
  }
  // Leaves out forced moves the broken rule does not need, so the proof can be followed.
  function shorten(trial, advance, play) {
    const [first, ...rest] = trial.moves,
      check = (moves) => {
        const kept = [first];
        let state = advance(play(kept));
        for (const [i, v] of moves) {
          if (state.end) break;
          if (!state.found.some((h) => h.cells[0] === i && h.value === v)) return null;
          kept.push([i, v]);
          state = advance(play(kept));
        }
        return state.end ? { moves: kept, end: state.end } : null;
      };
    let best = check(rest) || { moves: trial.moves, end: trial.end };
    for (let size = Math.ceil(rest.length / 2); size; size = size > 1 ? Math.ceil(size / 2) : 0)
      for (let k = best.moves.length - size; k > 0; k -= size) {
        const without = check([...best.moves.slice(1, k), ...best.moves.slice(k + size)]);
        if (without) best = without;
        k = Math.min(k, best.moves.length);
      }
    return best;
  }
  // Boards tried in one look ahead; enough for the largest official board.
  const LOOK_AHEAD = 6000;
  // What Hint shows: a direct step, else a narrower choice, else a short trial. `until` is when
  // the player has waited long enough, on the clock of performance.now().
  function hint(p, s, until = Infinity) {
    // After a wrong name, testing everybody says more than "that one is wrong".
    if (p.type === 'witness' && s.accused != null && !C.registry.witness.complete(p, s))
      return witnessDeduction(p) || deduction(p, s);
    const direct = deduction(p, s);
    if (
      p.type === 'scene' &&
      (!direct || (!direct.person && direct.cells.length && !/^Revisit/.test(direct.rule)))
    )
      return sceneAhead(p, s, until) || direct;
    if (p.type === 'bridges' && !direct && !C.registry.bridges.complete(p, s))
      return bridgesAhead(p, s, until);
    if (p.type === 'network' && /^(Revisit|Build the network)/.test(direct?.rule))
      return networkAhead(p, s, until) || direct;
    if (direct || !Array.isArray(s.cells) || C.registry[p.type].complete(p, s)) return direct;
    return (['sudoku', 'futoshiki'].includes(p.type) && narrow(p, s)) || lookAhead(p, s, until);
  }
  function recap(p, s) {
    if (!C.registry[p.type].complete(p, s)) return [];
    if (p.type === 'scene') {
      const rows = p.people.map((person) => {
        const i = s.placements[person.id];
        return `${person.name}${person.id === p.victim ? ' (victim)' : ''} — ${p.roomNames[p.rooms[i]]}, ${at(i, p.size)}.`;
      });
      const culprit = p.people.find((person) => person.id === C.murderer(p, s));
      return [
        ...rows,
        `${culprit.name} is the only suspect sharing the victim’s room. All ${p.clues.length} clues fit.`,
      ];
    }
    if (p.type === 'dossier') {
      const a = X.dossierAssignments(p, s);
      return [
        ...p.people.map(
          (name, i) =>
            `${name} — ${p.categories.map((cat, k) => cat.values[a[k * p.size + i]]).join(' · ')}.`,
        ),
        `${p.people[a.slice(p.size).indexOf(p.targetItem)]} carried the ${p.categories[1].values[p.targetItem]}. All ${p.clues.length} clues fit.`,
      ];
    }
    if (p.type === 'witness')
      return [
        typeof p.action === 'string' && p.action.trim()
          ? `${p.people[s.accused]} is the person who ${X.witnessAction(p)}; exactly ${p.trueCount} true account${p.trueCount === 1 ? '' : 's'}.`
          : `${p.people[s.accused]} is the culprit consistent with exactly ${p.trueCount} true account${p.trueCount === 1 ? '' : 's'}.`,
        ...p.statements.map(
          (statement, i) =>
            `Account ${i + 1}: ${X.truth(statement, s.accused) ? 'true' : 'false'} — ${X.witnessText(p, statement)}`,
        ),
      ];
    const summaries = {
      bridges: `All ${p.islands?.length || 0} islands meet their counts in one connected network.`,
      sudoku: 'Each number appears once per row, column and box.',
      futoshiki: 'Each number appears once per row and column; all inequalities hold.',
      binary: 'Lines are balanced and distinct, with no three equal neighbours.',
      nonogram: 'Filled runs match every row and column clue.',
      lightup: 'Every open square is lit; numbered walls and lantern sight lines all fit.',
      tents: 'Tents have distinct trees, do not touch and match all edge counts.',
      aquarium: 'Each tank is level and all row and column totals match.',
      network: 'All connectors fit in one network linked to the source.',
      trail: 'Consecutive numbers form one unbroken path through every square.',
    };
    return [summaries[p.type] || 'Every rule is satisfied.'];
  }
  // The named steps a hint walk takes from the fresh board (#835). Only applicable steps count:
  // cell values, Alibi-file marks and scene placements; corrections and nudges end the walk.
  // Memoised per puzzle object (a 15x15 walk is tens of ms): a Workshop rehearsal keeps the draft's
  // id and revision while its clues change, but each run clones the puzzle. A failure only hides the line.
  const walked = new WeakMap();
  function techniques(p) {
    if (walked.has(p)) return walked.get(p);
    const used = new Map();
    try {
      const s = C.registry[p.type].initial(p);
      for (let step = 0; step < 4 * p.size ** 2; step++) {
        const h = deduction(p, s);
        if (!h || /^Revisit/.test(h.rule)) break;
        if (h.value !== undefined && h.cells?.length === 1 && Array.isArray(s.cells))
          s.cells[h.cells[0]] = h.value;
        else if (h.mark) s.marks[h.mark.cell] = h.mark.value;
        else if (h.person) s.placements[h.person] = h.cells[0];
        else break;
        used.set(h.rule, (used.get(h.rule) || 0) + 1);
      }
    } catch {
      used.clear();
    }
    const result = [...used].sort((x, y) => y[1] - x[1]);
    walked.set(p, result);
    return result;
  }
  // A long reason, taken a step at a time beside the board. Lines are steps already; a single long
  // line is parted where a new thought starts. Short reasons stay whole.
  function parts(message) {
    const list = message
      .replace(/ (?=Suppose |Each of the others|So |Fill its|(?:Row|Column) \w+ needs \d)/g, '\n')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    if (message.length < 320 || list.length < 3) return [{ text: message, guess: '' }];
    // Where to start from is no step of its own.
    if (list[0].startsWith('Start with')) list.splice(0, 2, `${list[0]}\n${list[1]}`);
    let guess = '';
    return list.map((text) => {
      guess = /^So .* is not at /.test(text)
        ? ''
        : text.match(/^Suppose (.*? stands at [A-Z]\d+)\./m)?.[1] || guess;
      return { text, guess };
    });
  }
  // The sheet of a shown step: docked so that the board stays in view, with the squares it speaks of
  // marked there: a solid edge where something goes or is supposed to go, a dotted one elsewhere.
  function walk(box, p, hint) {
    const list =
        p.type === 'witness'
          ? hint.message.split('\n').map((text) => ({ text, guess: '' }))
          : parts(hint.message),
      doc = box.ownerDocument,
      view = doc.defaultView,
      host = box.querySelector('.hint-step') || box,
      sheet = box.closest('dialog'),
      witness = p.type === 'witness',
      some = doc.querySelector('[id^="cell-"], [id^="mark-"]'),
      board =
        some?.closest('.grid-shell, .tb-sheet, .bridge-map, .logic-table, .statement-list') || some,
      spot = (i) => {
        const own = doc.getElementById(`mark-${i}`);
        return witness ? own?.closest('.statement') : own || doc.getElementById(`cell-${i}`);
      },
      long = list.length > 1;
    if (!board) return;
    let now = 0;
    const make = (tag, cls, text = '') => {
        const el = doc.createElement(tag);
        el.className = cls;
        el.textContent = text;
        return el;
      },
      told = make('div', 'hint-told'),
      row = make('div', 'hint-turn'),
      back = make('button', 'btn secondary small', 'Back'),
      count = make('span', 'hint-count'),
      next = make('button', 'btn small'),
      marks = new Map(),
      named = (text) =>
        witness
          ? (text.match(/: accounts? ([\d, ]+) would/)?.[1].split(', ') || []).map((x) => x - 1)
          : p.type === 'dossier'
            ? [] // "The box at A4" is the name of a box, not a square.
            : [...text.replace(/box at \w+/g, '').matchAll(/\b([A-Z])(\d+)\b/g)]
                .map(([, column, line]) => [column.charCodeAt(0) - 65, line - 1])
                .filter(([x, y]) => x < p.size && y < p.size)
                .map(([x, y]) => y * p.size + x),
      goal = hint.cells?.length ? hint.cells : named(list[list.length - 1].text);
    const clear = () => {
      for (const [el, cls] of marks) el.classList.remove(cls);
      marks.clear();
    };
    const mark = (cells, cls) => {
      if (hint.tank === undefined)
        // A tank is marked already.
        for (const i of cells) {
          const el = spot(i);
          if (el && !marks.has(el)) marks.set(el, cls);
        }
    };
    // Scrolls only when the sheet or the screen's edge covers something.
    const reveal = () => {
      const area = sheet.getBoundingClientRect(),
        place = () => board.getBoundingClientRect(),
        edge = area.left < place().right ? area.top : view.innerHeight,
        scroll = (top) => view.scrollBy({ top, behavior: 'instant' }),
        target = ([...marks].find(([, cls]) => cls === 'hint-at') || [...marks][0])?.[0];
      if (place().top < 0 || place().bottom > edge) {
        board.scrollIntoView({ block: 'start', behavior: 'instant' });
        scroll(place().top - 8);
      }
      if (!target) return;
      if (target.closest('.zoomed'))
        target.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
      // All the marks if they fit, else from the first one on.
      const spans = [...marks.keys()].map((el) => el.getBoundingClientRect()),
        low = Math.max(...spans.map((x) => x.bottom)) + 8 - edge,
        room = Math.min(...spans.map((x) => x.top)) - 8;
      if (low > 0)
        scroll(Math.max(target.getBoundingClientRect().bottom + 8 - edge, Math.min(low, room)));
    };
    // The words give way, never the buttons under them or the board above.
    const fit = () => {
      const area = sheet.getBoundingClientRect(),
        over = board.getBoundingClientRect(),
        cover = area.left < over.right ? Math.max(0, over.bottom - area.top) : 0,
        extra = Math.max(cover, sheet.scrollHeight - sheet.clientHeight);
      if (extra) told.style.maxHeight = `${Math.max(72, told.offsetHeight - extra)}px`;
      told.scrollTop = 0;
    };
    const show = () => {
      const { text, guess } = list[now];
      told.style.maxHeight = '';
      told.replaceChildren(
        ...(guess && !/^Suppose/m.test(text)
          ? [make('p', 'hint-guess', `While supposing that ${guess}:`)]
          : []),
        make('p', '', text),
      );
      count.textContent = `${now + 1} of ${list.length}`;
      back.setAttribute('aria-disabled', String(!now));
      next.textContent = now + 1 < list.length ? 'Next step' : 'Back to the board';
      clear();
      mark(now + 1 < list.length ? named(guess) : goal, 'hint-at');
      mark(named(text), 'hint-if');
      for (const [el, cls] of marks) el.classList.add(cls);
      reveal();
      fit();
    };
    const open = () => {
      const on = host === box || host.open;
      sheet.classList.toggle('hint-walk', on);
      if (!on) return clear();
      // Until now the whole reason waited here as plain text.
      if (!told.isConnected) {
        for (const node of [...host.childNodes]) if (node.nodeType === 3) node.remove();
        host.append(told, ...(long ? [row] : []));
      }
      show();
      const to = long ? next : sheet.querySelector('.dialog-actions button');
      // A screen reader reads the step with the button that the focus lands on.
      to.setAttribute('aria-describedby', told.id);
      to.focus({ preventScroll: true });
    };
    told.id = 'hint-told';
    told.setAttribute('aria-live', 'polite');
    back.type = next.type = 'button';
    back.onclick = () => now && (now--, show());
    // The last step stays: neither a held key nor a hasty second tap closes it.
    let ready = 0;
    next.onkeydown = (e) => !e.repeat; // false cancels a held key
    next.onclick = () => {
      if (now + 1 < list.length) {
        now++;
        show();
        ready = performance.now() + 350;
      } else if (performance.now() > ready) sheet.close();
    };
    row.append(back, count, next);
    host.addEventListener('toggle', open);
    sheet.addEventListener('close', clear, { once: true });
    if (host === box) open();
  }
  C.insights = { deduction, hint, recap, parts, techniques, walk };
  if (typeof module !== 'undefined' && module.exports) module.exports = C.insights;
})(globalThis);
