function normalizeText(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

export function splitCombinedDescription(value) {
  const text = normalizeText(value);
  const newlineIndex = text.indexOf("\n");

  if (newlineIndex <= 0) {
    return { subtitle: "", description: text };
  }

  const subtitle = text.slice(0, newlineIndex).trim();
  const description = text.slice(newlineIndex + 1).trim();

  if (!subtitle || !description) {
    return { subtitle: "", description: text };
  }

  return { subtitle, description };
}

export function resolveProductContent(product, options = {}) {
  const source =
    product && typeof product === "object" && !Array.isArray(product)
      ? product
      : {};
  const productDescription = normalizeText(source.description);
  const overrideDescription = normalizeText(options.description);
  let subtitle = normalizeText(source.subtitle);
  let description = productDescription;

  if (!subtitle && description) {
    const split = splitCombinedDescription(description);
    subtitle = split.subtitle;
    description = split.description;
  }

  if (overrideDescription) {
    const override = splitCombinedDescription(overrideDescription);

    if (!subtitle && override.subtitle) {
      subtitle = override.subtitle;
      description = override.description;
    } else {
      description = overrideDescription;
    }
  }

  return { subtitle, description };
}
