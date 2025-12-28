import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import * as toml from 'toml';
import Ajv, { ValidateFunction } from 'ajv';
import * as semver from 'semver';

/**
 * Result of a validation operation
 */
export interface ValidationResult {
	success: boolean;
	errors: string[];
	warnings: string[];
}

/**
 * Deployment target configuration
 */
export interface DeploymentTarget {
	name: string;
	configPath: string;
	envFile?: string;
	dependencies?: Record<string, string>;
}

/**
 * Main validator class for deployment configurations
 */
export class DeployValidator {
	private ajv: Ajv;
	private schemas: Map<string, ValidateFunction>;

	constructor() {
		this.ajv = new Ajv({ allErrors: true, strict: false });
		this.schemas = new Map();
	}

	/**
	 * Register a JSON schema for validation
	 */
	registerSchema(name: string, schema: object): void {
		const validate = this.ajv.compile(schema);
		this.schemas.set(name, validate);
	}

	/**
	 * Parse configuration file based on extension
	 */
	parseConfigFile(filePath: string): unknown {
		const content = fs.readFileSync(filePath, 'utf-8');
		const ext = path.extname(filePath).toLowerCase();

		switch (ext) {
			case '.yaml':
			case '.yml':
				return yaml.load(content);
			case '.json':
				return JSON.parse(content);
			case '.toml':
				return toml.parse(content);
			default:
				throw new Error(`Unsupported config file format: ${ext}`);
		}
	}

	/**
	 * Validate a config file against a registered schema
	 */
	validateConfig(filePath: string, schemaName: string): ValidationResult {
		const result: ValidationResult = { success: true, errors: [], warnings: [] };

		try {
			const config = this.parseConfigFile(filePath);
			const validate = this.schemas.get(schemaName);

			if (!validate) {
				result.errors.push(`Schema '${schemaName}' not found`);
				result.success = false;
				return result;
			}

			if (!validate(config)) {
				result.success = false;
				validate.errors?.forEach((err) => {
					result.errors.push(`${err.instancePath || '/'}: ${err.message}`);
				});
			}
		} catch (err) {
			result.success = false;
			result.errors.push(`Failed to parse ${filePath}: ${(err as Error).message}`);
		}

		return result;
	}

	/**
	 * Check environment variables against a template file
	 */
	checkEnvCompleteness(envFile: string, templateFile: string): ValidationResult {
		const result: ValidationResult = { success: true, errors: [], warnings: [] };

		try {
			const templateVars = this.parseEnvFile(templateFile);
			const actualVars = fs.existsSync(envFile) ? this.parseEnvFile(envFile) : new Set<string>();

			// Check for missing required variables
			for (const varName of templateVars) {
				if (!actualVars.has(varName) && !process.env[varName]) {
					result.errors.push(`Missing environment variable: ${varName}`);
					result.success = false;
				}
			}

			// Warn about extra variables not in template
			for (const varName of actualVars) {
				if (!templateVars.has(varName)) {
					result.warnings.push(`Extra environment variable not in template: ${varName}`);
				}
			}
		} catch (err) {
			result.success = false;
			result.errors.push(`Failed to check env files: ${(err as Error).message}`);
		}

		return result;
	}

	/**
	 * Parse .env file and extract variable names
	 */
	private parseEnvFile(filePath: string): Set<string> {
		const content = fs.readFileSync(filePath, 'utf-8');
		const vars = new Set<string>();

		content.split('\n').forEach((line) => {
			const trimmed = line.trim();
			if (trimmed && !trimmed.startsWith('#')) {
				const match = trimmed.match(/^([A-Z_][A-Z0-9_]*)\s*=/);
				if (match) {
					vars.add(match[1]);
				}
			}
		});

		return vars;
	}

	/**
	 * Detect dependency version conflicts across deployment targets
	 */
	detectVersionConflicts(targets: DeploymentTarget[]): ValidationResult {
		const result: ValidationResult = { success: true, errors: [], warnings: [] };
		const dependencyVersions: Map<string, { version: string; target: string }[]> = new Map();

		// Collect all dependency versions across targets
		for (const target of targets) {
			if (!target.dependencies) continue;

			for (const [dep, version] of Object.entries(target.dependencies)) {
				if (!dependencyVersions.has(dep)) {
					dependencyVersions.set(dep, []);
				}
				dependencyVersions.get(dep)!.push({ version, target: target.name });
			}
		}

		// Check for conflicts
		for (const [dep, versions] of dependencyVersions) {
			if (versions.length < 2) continue;

			const uniqueVersions = [...new Set(versions.map((v) => v.version))];
			if (uniqueVersions.length > 1) {
				// Check if versions are incompatible
				const hasConflict = this.checkVersionIncompatibility(uniqueVersions);
				if (hasConflict) {
					const details = versions.map((v) => `${v.target}: ${v.version}`).join(', ');
					result.errors.push(`Version conflict for '${dep}': ${details}`);
					result.success = false;
				} else {
					const details = versions.map((v) => `${v.target}: ${v.version}`).join(', ');
					result.warnings.push(`Version mismatch for '${dep}': ${details}`);
				}
			}
		}

		return result;
	}

	/**
	 * Check if version ranges are incompatible
	 */
	private checkVersionIncompatibility(versions: string[]): boolean {
		const cleaned = versions.map((v) => semver.coerce(v)?.version).filter(Boolean) as string[];
		if (cleaned.length < 2) return false;

		// Check if major versions differ (breaking change)
		const majors = new Set(cleaned.map((v) => semver.major(v)));
		return majors.size > 1;
	}
}

export default DeployValidator;