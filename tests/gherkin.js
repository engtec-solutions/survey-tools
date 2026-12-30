// Runs feature files with the test runner of Node.js. It knows the parts of Gherkin that the
// features here use: Background, Scenario, Scenario Outline with Examples, tables and text blocks.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";

const cellsOf = (line) => line.slice(1, -1).split("|").map((c) => c.trim());

export function parse(text) {
  const feature = { name: "", background: [], scenarios: [] };
  let steps = null;
  let scenario = null;
  let inExamples = false;
  let block = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (block) {
      if (line === '"""') {
        steps.at(-1).text = block.lines.map((l) => l.slice(block.indent)).join("\n");
        block = null;
      } else block.lines.push(raw);
      continue;
    }
    const [, keyword, rest] = line.match(/^(Feature|Background|Scenario Outline|Scenario|Examples):\s*(.*)$/) ?? [];
    if (line === "" || line.startsWith("#")) continue;
    if (line === '"""') {
      block = { indent: raw.indexOf('"""'), lines: [] };
    } else if (keyword === "Feature") {
      feature.name = rest;
    } else if (keyword === "Background") {
      steps = feature.background;
    } else if (keyword === "Examples") {
      inExamples = true;
    } else if (keyword) {
      scenario = { name: rest, steps: [], examples: [] };
      feature.scenarios.push(scenario);
      steps = scenario.steps;
      inExamples = false;
    } else if (line.startsWith("|")) {
      if (inExamples) scenario.examples.push(cellsOf(line));
      else (steps.at(-1).table ??= []).push(cellsOf(line));
    } else if (/^(Given|When|Then|And|But) /.test(line)) {
      steps.push({ line: line.replace(/^\w+ /, "") });
    } else if (steps) {
      throw new Error(`This line is not understood: ${line}`);
    }
  }
  return feature;
}

/** One scenario for each row of the examples, with the values in place. */
function expand({ name, steps, examples }) {
  if (examples.length === 0) return [{ name, steps }];
  const [titles, ...rows] = examples;
  const fill = (text, row) => text?.replace(/<([^>]+)>/g, (all, key) => row[titles.indexOf(key)] ?? all);
  return rows.map((row) => ({
    name: `${name} (${row.join(", ")})`,
    steps: steps.map((s) => ({ ...s, line: fill(s.line, row), text: fill(s.text, row), table: s.table?.map((cells) => cells.map((c) => fill(c, row))) })),
  }));
}

/**
 * Runs every feature in a folder. `steps` is a list of [pattern, function]. The function gets the
 * world of the scenario, the values from the pattern, and then the table or the text block.
 */
export function run(folder, steps, { createWorld, endWorld, skip }) {
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".feature")).sort()) {
    const feature = parse(readFileSync(join(folder, file), "utf8"));
    describe(feature.name, { skip }, () => {
      for (const scenario of feature.scenarios.flatMap(expand)) {
        test(scenario.name, async () => {
          const world = await createWorld();
          try {
            for (const { line, table, text } of [...feature.background, ...scenario.steps]) {
              const found = steps.filter(([pattern]) => pattern.test(line));
              if (found.length !== 1) throw new Error(`${found.length} steps match: ${line}`);
              const [pattern, action] = found[0];
              try {
                await action(world, ...line.match(pattern).slice(1), table ?? text);
              } catch (error) {
                error.message = `${line}\n${error.message}`;
                throw error;
              }
            }
          } finally {
            await endWorld?.(world);
          }
        });
      }
    });
  }
}
