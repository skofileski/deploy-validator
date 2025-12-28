#!/usr/bin/env node
import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import * as path from 'path';
import { DeployValidator, ValidationResult, DeploymentTarget } from './index';

const program = new Command();
const validator = new DeployValidator();

/**
 * Print validation results with colors
 */
function printResult(label: string, result: ValidationResult): void {
	const status = result.success ? chalk.green('✓ PASS') : chalk.red('✗ FAIL');
	console.log(`\n${label}: ${status}`);

	result.errors.forEach((err) => {
		console.log(chalk.red(`  ERROR: ${err}`));
	});

	result.warnings.forEach((warn) => {
		console.log(chalk.yellow(`  WARN: ${warn}`));
	});
}

program
	.name('deploy-validator')
	.description('Validate deployment configurations before pushing to production')
	.version('1.0.0');

program
	.command('validate')
	.description('Validate a config file against a JSON schema')
	.requiredOption('-c, --config <path>', 'Path to config file (YAML, JSON, or TOML)')
	.requiredOption('-s, --schema <path>', 'Path to JSON schema file')
	.action((options) => {
		try {
			const schemaContent = JSON.parse(fs.readFileSync(options.schema, 'utf-8'));
			validator.registerSchema('custom', schemaContent);

			const result = validator.validateConfig(options.config, 'custom');
			printResult(`Config validation: ${options.config}`, result);

			process.exit(result.success ? 0 : 1);
		} catch (err) {
			console.error(chalk.red(`Error: ${(err as Error).message}`));
			process.exit(1);
		}
	});

program
	.command('check-env')
	.description('Check environment variables against a template')
	.requiredOption('-e, --env <path>', 'Path to .env file')
	.requiredOption('-t, --template <path>', 'Path to .env.template file')
	.action((options) => {
		const result = validator.checkEnvCompleteness(options.env, options.template);
		printResult('Environment check', result);

		process.exit(result.success ? 0 : 1);
	});

program
	.command('check-deps')
	.description('Check for dependency version conflicts across targets')
	.requiredOption('-f, --file <path>', 'Path to targets JSON file')
	.action((options) => {
		try {
			const targetsContent = fs.readFileSync(options.file, 'utf-8');
			const targets: DeploymentTarget[] = JSON.parse(targetsContent);

			const result = validator.detectVersionConflicts(targets);
			printResult('Dependency conflict check', result);

			process.exit(result.success ? 0 : 1);
		} catch (err) {
			console.error(chalk.red(`Error: ${(err as Error).message}`));
			process.exit(1);
		}
	});

program
	.command('full')
	.description('Run full validation from a deploy-validator.json config')
	.option('-c, --config <path>', 'Path to deploy-validator.json', 'deploy-validator.json')
	.action((options) => {
		try {
			const configPath = path.resolve(options.config);
			const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
			let allPassed = true;

			console.log(chalk.blue('\n=== Deploy Validator ===\n'));

			// Validate schemas
			if (config.schemas) {
				for (const schemaConfig of config.schemas) {
					const schemaContent = JSON.parse(fs.readFileSync(schemaConfig.schemaPath, 'utf-8'));
					validator.registerSchema(schemaConfig.name, schemaContent);

					for (const configFile of schemaConfig.files) {
						const result = validator.validateConfig(configFile, schemaConfig.name);
						printResult(`Schema validation: ${configFile}`, result);
						if (!result.success) allPassed = false;
					}
				}
			}

			// Check environment variables
			if (config.envCheck) {
				const result = validator.checkEnvCompleteness(
					config.envCheck.envFile,
					config.envCheck.templateFile
				);
				printResult('Environment check', result);
				if (!result.success) allPassed = false;
			}

			// Check dependency conflicts
			if (config.targets) {
				const result = validator.detectVersionConflicts(config.targets);
				printResult('Dependency conflicts', result);
				if (!result.success) allPassed = false;
			}

			console.log('\n' + (allPassed ? chalk.green('All validations passed!') : chalk.red('Some validations failed!')));
			process.exit(allPassed ? 0 : 1);
		} catch (err) {
			console.error(chalk.red(`Error: ${(err as Error).message}`));
			process.exit(1);
		}
	});

program.parse();