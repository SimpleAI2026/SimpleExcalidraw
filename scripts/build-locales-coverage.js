const { readdirSync, readFileSync, writeFileSync } = require("fs");
const localesDir = `${__dirname}/../src/locales`;
const percentagesPath = `${localesDir}/percentages.json`;
const files = readdirSync(localesDir);

const flatten = (object = {}, result = {}, extraKey = "") => {
  for (const key in object) {
    if (typeof object[key] !== "object") {
      result[extraKey + key] = object[key];
    } else {
      flatten(object[key], result, `${extraKey}${key}.`);
    }
  }
  return result;
};

const locales = files.filter(
  (file) => file !== "README.md" && file !== "percentages.json",
);

let existingPercentages = {};
try {
  existingPercentages = JSON.parse(readFileSync(percentagesPath, "utf8"));
} catch {}

const percentages = { ...existingPercentages };

for (let index = 0; index < locales.length; index++) {
  const currentLocale = locales[index];
  const data = flatten(require(`${__dirname}/../src/locales/${currentLocale}`));

  const allKeys = Object.keys(data);
  const translatedKeys = allKeys.filter((item) => data[item] !== "");
  const percentage = Math.floor((100 * translatedKeys.length) / allKeys.length);
  percentages[currentLocale.replace(".json", "")] = percentage;
}

writeFileSync(
  percentagesPath,
  `${JSON.stringify(percentages, null, 2)}\n`,
  "utf8",
);
