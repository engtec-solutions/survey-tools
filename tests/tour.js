// Goes through every page of the accessible version in every state: empty, filled in, with errors
// and with results. `look` is called at each one, with a name for the state.

const press = (w, name) => w.press(`find.named("button", ${JSON.stringify(name)})`);
const openAll = (w) => w.evaluate(`document.querySelectorAll("main details").forEach((d) => { d.open = true; })`).then(() => w.settle());

/** Opens each page and all of its closed parts. */
async function pages(w, state, names, look) {
  for (const name of names) {
    await w.show(name);
    await openAll(w);
    await look(`${state}, ${name || "tasks"}`);
  }
}

/** Presses the first button of the form on each page, after it types wrong values in the boxes. */
async function mistakes(w, state, names, values, look) {
  for (const name of names) {
    await w.show(name);
    for (const [label, text] of values[name] ?? []) await w.write(label, text);
    await w.press(name === "problem" ? `document.querySelector("main .button.first")` : `document.querySelector("main form .button.first")`);
    if (!await w.evaluate(`Boolean(document.querySelector(".errors"))`)) throw new Error(`The page ${name} shows no errors.`);
    await look(`${state}, ${name}`);
  }
}

async function traverse(w, tool, look) {
  await w.go(`accessible/${tool}/`);
  await pages(w, "empty", ["", "type", "point/start", "stations", "station/0", "limits", "results", "files", "method", "problem"], look);
  const setting = { bowditch: "Smallest accuracy ratio, 1 in", "least-squares": "Largest standardised residual" }[tool];
  await mistakes(w, "errors", ["point/start_ref", "station/0", "limits", "files", "problem"], { limits: [[setting, "0"]] }, look);
  await w.go(`accessible/${tool}/?example=link-traverse`);
  await pages(w, "filled in", ["", "type", "point/end", "stations", "station/1", "station/5", "limits", "results", "files", "problem"], look);
  await w.show("stations");
  await press(w, "Remove T2");
  await look("a message, stations");
  await press(w, "Undo");
  // A wrong distance gives a result that fails, with a flag.
  await w.show("station/1");
  await w.write("Distance to the next station (metres)", "135.366");
  await pages(w, "a result that fails", ["", "results"], look);
  await mistakes(w, "a wrong value", ["station/1"], { "station/1": [["Minutes", "75"], ["Distance to the next station (metres)", "x"]] }, look);
  await pages(w, "a wrong value", ["", "stations", "results", "station/1/angle"], look);
}

async function transformation(w, look) {
  const all = ["", "grids", "common", "common/0", "settings", "results", "points", "direction", "add", "converted", "files", "method", "problem"];
  await w.go("accessible/grid-transformation/");
  await pages(w, "empty", all, look);
  await mistakes(w, "errors", ["grids", "common/0", "settings", "add", "points", "files", "problem"], { grids: [["Name of the second grid", "National grid"]], settings: [["Limit for the residuals (millimetres)", "0"]] }, look);
  await w.go("accessible/grid-transformation/?example=site-grid");
  await pages(w, "filled in", [...all, "columns", "list", "export"], look);
  await w.show("settings");
  await w.press(`find.named("label", "Enter the scale")`);
  await press(w, "Save and continue");
  await look("errors, the scale");
  await w.press(`find.named("label", "Compute the scale")`);
  await w.show("common/2");
  await w.write("Easting in Site grid", "1134.291");
  await pages(w, "a result that fails", ["", "common", "results", "converted"], look);
}

export async function tour(w, tool, look) {
  if (tool === "front page") {
    await w.go("accessible/");
    await pages(w, "front page", ["", "problem"], look);
    await mistakes(w, "errors", ["problem"], {}, look);
  } else if (tool === "grid-transformation") await transformation(w, look);
  else await traverse(w, tool, look);
}
