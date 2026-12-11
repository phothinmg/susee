// import ts6 from "@suseejs/ts6";
import { type CheckOptions, logError } from "@suseejs/susee_bundler";
import { type MinifyOptions } from "oxc-minify";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export type OutputFormat = ("commonjs" | "esm")[];
export interface EntryPoint {
  /**
   * Entry of file path of package
   *
   * required
   */
  entry: string;
  /**
   * Info for output
   *
   * required
   */
  /**
   *  path for package
   *
   * required
   */
  exportPath: "." | `./${string}`;
  /**
   * Output module type of package
   *
   * default - [esm]
   */
  format?: OutputFormat;
  /**
   * Custom tsconfig.json path for package typescript compiler options
   *
   * Priority -
   *  1. this custom tsconfig.json
   *  2. tsconfig.json at root directory
   *  3. default compiler options of susee
   *
   * default - undefined
   *
   */
  tsconfigFilePath?: string | undefined;
  /**
   * Lint checks to run on the bundled output.
   *
   * default - { checkAnonymous: false, checkDefaultExports: false, checkNpmInstalled: false }
   */
  checks?: CheckOptions;
  /**
   * Minify the bundled output.
   *
   * Pass `true` for default minification, or an object with custom MinifyOptions.
   *
   * default - false
   */
  minify?: boolean | { options: MinifyOptions };
}
/**
 * Configuration for Susee Bundler
 */
export interface SuSeeConfig {
  /**
   * Array of entry points object
   *
   * required
   */
  entryPoints: EntryPoint[];
  /**
   * Out directory
   *
   * default - dist
   */
  outDir?: string;
  /**
   * Allow bundler to update your package.json.
   *
   * default - false
   */
  allowUpdatePackageJson?: boolean;
}

/**
 * Finds the path of the susee.config file if it exists.
 * It checks for the existence of "susee.config.ts", "susee.config.js", and "susee.config.mjs" in the current working directory.
 * The first file found is returned.
 * @returns {string | undefined} - path to the susee.config file or undefined if it does not exist.
 */
const getSuseeConfigPath = (): string | undefined => {
  const fileNames = ["susee.config.ts", "susee.config.js", "susee.config.mjs"];
  let configFile: string | undefined;
  for (const file of fileNames) {
    const filePath = path.resolve(process.cwd(), file);
    if (fs.existsSync(filePath)) {
      configFile = filePath;
      break;
    }
  }
  return configFile;
};

/**
 * Checks if the given entries have at least one entry and if there are any duplicate export paths.
 * If there are no entries, it will exit with code 1 and print an error message.
 * If there are any duplicate export paths, it will exit with code 1 and print an error message.
 * It will also check if each entry file exists, if not, it will exit with code 1 and print an error message.
 * @param {EntryPoint[]} entries - array of entry points
 */
function checkEntries(entries: EntryPoint[]) {
  if (entries.length < 1) {
    const info = "At least one entry required";
    const cause = "No entry found in susee.config file or build options";
    logError(info, cause, true);
  }
  const objectStore: Record<string, boolean> = {};
  const duplicateExportPaths: string[] = [];

  for (const obj of entries) {
    const value = obj.exportPath;

    if (objectStore[value]) {
      duplicateExportPaths.push(`"${value}"`);
    } else {
      objectStore[value] = true;
    }
  }
  if (duplicateExportPaths.length > 0) {
    const info = "Found duplicated export paths/path";
    const cause = `Duplicate export paths/path (${duplicateExportPaths.join(",")}) found in your susee.config file or build options , that will error for bundled output`;
    logError(info, cause, true);
  }

  for (const obj of entries) {
    if (!fs.existsSync(path.resolve(process.cwd(), obj.entry))) {
      const info = "Entry file error";
      const cause = `Entry file ${obj.entry} does not exist.`;
      logError(info, cause, true);
    }
  }
}

export type BuildEntryPoint = {
  entry: string;
  exportPath: "." | `./${string}`;
  format: OutputFormat;
  outputDirectoryPath: string;
  tsconfigFilePath: string | undefined;
  checks: CheckOptions;
  minify: boolean | { options: MinifyOptions };
};
export type BuildOptions = {
  buildEntryPoints: BuildEntryPoint[];
  updatePackage: boolean;
  outDir: string;
};

/**
 * Generates normalized build options from the user config.
 * It validates entry points, applies default values, removes duplicate formats,
 * resolves the output directory for each export path, and keeps duplicate declaration handling fail-fast.
 * @param {SuSeeConfig} config - raw susee configuration object.
 * @returns {BuildOptions} normalized build options for the compiler.
 */
function generateBuildOptions(config: SuSeeConfig): BuildOptions {
  const outDir = config.outDir ?? "dist";
  const points: BuildEntryPoint[] = [];
  checkEntries(config.entryPoints);
  for (const ent of config.entryPoints) {
    const entry = ent.entry;
    const exportPath = ent.exportPath;
    const format: OutputFormat = ent.format
      ? [...new Set(ent.format)]
      : ["esm"];
    const tsconfigFilePath = ent.tsconfigFilePath ?? undefined;
    const outputDirectoryPath =
      ent.exportPath === "." ? outDir : `${outDir}${ent.exportPath.slice(1)}`;
    const checks: CheckOptions = {
      checkAnonymous: ent.checks?.checkAnonymous ?? false,
      checkDefaultExports: ent.checks?.checkDefaultExports ?? false,
      checkNpmInstalled: ent.checks?.checkNpmInstalled ?? false,
    };
    const minify = ent.minify ?? false;
    points.push({
      entry,
      exportPath,
      format,
      outputDirectoryPath,
      tsconfigFilePath,
      checks,
      minify,
    });
  }
  return {
    buildEntryPoints: points,
    updatePackage: config.allowUpdatePackageJson ?? false,
    outDir,
  } as BuildOptions;
}

/**
 * Loads the susee config file from the current working directory and converts it into build options.
 * If no supported config file is found, it returns `undefined`.
 * @returns {Promise<BuildOptions | undefined>} normalized build options or undefined when no config file exists.
 */
async function finalSuseeConfig(): Promise<BuildOptions | undefined> {
  const configPath = getSuseeConfigPath();
  if (configPath) {
    const _default: { default: SuSeeConfig } = await import(
      pathToFileURL(configPath).href
    );
    const config = _default.default;
    return generateBuildOptions(config);
  }
}

async function generateFinalBuildOptions(options?: SuSeeConfig):Promise<BuildOptions> {
  let buildOptions = {} as BuildOptions;
  const _buildOptions = await finalSuseeConfig();
  if (!options && !_buildOptions) {
    const info =
      "Required build options or susee config file at root.You can use `npx susee init` to create susee config file at root";
    const cause = "No build options or susee config file at root.";
    logError(info, cause, true);
  }
  if (options) {
    buildOptions = generateBuildOptions(options);
  } else if (_buildOptions) {
    buildOptions = _buildOptions;
  }
  return buildOptions;
}

export { generateFinalBuildOptions };
