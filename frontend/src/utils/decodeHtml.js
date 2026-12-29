// Fast zero-DOM HTML entity decoder (avoids creating textarea elements per string)
const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
};

const ENTITY_REGEX = /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi;

export function decodeHtmlString(str) {
  if (typeof str !== "string" || !str.includes("&")) {
    return str;
  }

  // Up to 2 passes handles double-encoded strings like "&amp;quot;" -> "&quot;" -> '"'
  let out = str;
  for (let pass = 0; pass < 2; pass++) {
    const next = out.replace(ENTITY_REGEX, (match, entity) => {
      if (entity[0] === "#") {
        const code =
          entity[1] === "x" || entity[1] === "X"
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);

        if (!Number.isNaN(code) && code >= 0 && code <= 0x10ffff) {
          return String.fromCodePoint(code);
        }
        return match;
      }

      const mapped = NAMED_ENTITIES[entity.toLowerCase()];
      return mapped !== undefined ? mapped : match;
    });
    if (next === out || !next.includes("&")) {
      out = next;
      break;
    }
    out = next;
  }
  return out;
}

export function decodeObject(obj) {
  if (typeof obj === "string") {
    return decodeHtmlString(obj);
  }

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      obj[i] = decodeObject(obj[i]);
    }
    return obj;
  }

  if (obj && typeof obj === "object") {
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        obj[key] = decodeObject(obj[key]);
      }
    }
    return obj;
  }

  return obj;
}
