import { Editor } from "./editor";
import { messages, pickLocale } from "./i18n";
import "./style.css";
import { createDoc } from "./tree";
import { View } from "./view";

const locale = pickLocale(navigator.languages);
const t = messages(locale);
document.documentElement.lang = locale;

const canvas = document.createElement("main");
canvas.className = "canvas";
document.body.append(canvas);

const view = new View(canvas, t.placeholder);
const doc = createDoc();
const editor = new Editor(doc, view, () => {});
editor.load(doc);
