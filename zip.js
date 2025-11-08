import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const OUTPUT_DIR = 'output';
const RECONSTRUCTED_DIR = 'reconstructed';

// Get preset name from command line argument or use default
const PRESET_NAME = process.argv[2] || 'Default';

/**
 * Parse YAML metadata from markdown content
 */
function parseYamlMetadata(content) {
  const yamlMatch = content.match(/```yaml\n# Prompt Metadata \(for reconstruction\)\n([\s\S]*?)```/);
  
  if (!yamlMatch) {
    return null;
  }
  
  const yamlContent = yamlMatch[1];
  const metadata = {};
  
  // Parse each line of YAML
  const lines = yamlContent.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex === -1) continue;
    
    const key = trimmed.substring(0, colonIndex).trim();
    let value = trimmed.substring(colonIndex + 1).trim();
    
    // Parse value types
    if (value === 'true') {
      value = true;
    } else if (value === 'false') {
      value = false;
    } else if (value.startsWith('"') && value.endsWith('"')) {
      // Remove quotes from strings
      value = value.slice(1, -1);
    } else if (value.startsWith('[') && value.endsWith(']')) {
      // Parse arrays (like injection_trigger)
      try {
        value = JSON.parse(value);
      } catch (e) {
        console.warn(`Could not parse array value for ${key}: ${value}`);
      }
    } else if (!isNaN(value) && value !== '') {
      // Parse numbers
      value = Number(value);
    }
    
    metadata[key] = value;
  }
  
  return metadata;
}

/**
 * Extract content from markdown file
 */
function extractContent(content) {
  const contentMatch = content.match(/## Content\n\n([\s\S]*)/);
  
  if (!contentMatch) {
    return '';
  }
  
  return contentMatch[1].trim();
}

/**
 * Read a markdown file and convert it to a prompt object
 */
function markdownToPrompt(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  
  const metadata = parseYamlMetadata(content);
  if (!metadata) {
    console.warn(`⚠️  Could not parse metadata from ${path.basename(filePath)}`);
    return null;
  }
  
  const promptContent = extractContent(content);
  
  // Create the prompt object with all fields
  const prompt = {
    ...metadata,
    content: promptContent
  };
  
  return prompt;
}

/**
 * Recursively read all .md files from a directory
 */
function getAllMarkdownFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  
  for (const file of files) {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    
    if (stat.isDirectory()) {
      getAllMarkdownFiles(filePath, fileList);
    } else if (file.endsWith('.md')) {
      fileList.push(filePath);
    }
  }
  
  return fileList;
}

/**
 * Generate sane defaults for a new prompt
 */
function generatePromptDefaults(filename, categoryName = null) {
  const baseName = path.basename(filename, '.md');
  
  return {
    identifier: randomUUID(),
    name: baseName.replace(/_/g, ' '), // Convert underscores to spaces
    role: 'system',
    system_prompt: false,
    marker: false,
    enabled: true,
    injection_position: 0,
    injection_depth: 4,
    forbid_overrides: false,
    injection_order: 100,
    injection_trigger: []
  };
}

/**
 * Detect new prompts in a category that aren't in metadata
 */
function detectNewPromptsInCategory(categoryDir, categoryPrompts) {
  const newPrompts = [];
  
  if (!fs.existsSync(categoryDir)) {
    return newPrompts;
  }
  
  const files = fs.readdirSync(categoryDir);
  const existingFilenames = new Set(categoryPrompts.map(p => p.filename));
  
  for (const file of files) {
    if (file.endsWith('.md') && file !== 'inline_instruction.md' && !existingFilenames.has(file)) {
      newPrompts.push(file);
    }
  }
  
  return newPrompts;
}

/**
 * Reconstruct a preset JSON from markdown files
 */
function reconstructPreset(presetName) {
  try {
    const presetDir = path.join(OUTPUT_DIR, presetName);
    
    if (!fs.existsSync(presetDir)) {
      console.error(`Error: Preset directory "${presetDir}" not found.`);
      console.log('Available presets:');
      const available = fs.readdirSync(OUTPUT_DIR).filter(f => 
        fs.statSync(path.join(OUTPUT_DIR, f)).isDirectory()
      );
      available.forEach(p => console.log(`  - ${p}`));
      process.exit(1);
    }
    
    console.log(`📖 Reading markdown files from ${presetDir}...\n`);
    
    // Check if reconstruction metadata exists
    const metadataPath = path.join(presetDir, 'reconstruction_metadata.json');
    if (!fs.existsSync(metadataPath)) {
      console.error('Error: reconstruction_metadata.json not found.');
      console.error('This file is required to properly reconstruct the preset.');
      process.exit(1);
    }
    
    // Load reconstruction metadata
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
    console.log(`✓ Loaded reconstruction metadata (character_id: ${metadata.character_id})`);
    console.log(`  - ${metadata.categories.length} categories`);
    console.log(`  - ${metadata.uncategorized.length} uncategorized prompts\n`);
    
    // Extract enabled states map (may not exist in older metadata files)
    const enabledStates = metadata.enabled_states || {};
    
    // Track identifier-based prompts (may not exist in older metadata files)
    const identifierPrompts = metadata.identifier_prompts || [];
    
    // Create a map of all prompts by identifier
    const promptMap = new Map();
    
    // Process regular markdown files (non-category prompts)
    const processPromptFile = (filePath, identifier) => {
      const prompt = markdownToPrompt(filePath);
      if (prompt) {
        promptMap.set(identifier, prompt);
        return true;
      }
      return false;
    };
    
    // Process uncategorized prompts
    let processedCount = 0;
    for (const item of metadata.uncategorized) {
      const filePath = path.join(presetDir, item.filename);
      if (fs.existsSync(filePath)) {
        if (processPromptFile(filePath, item.identifier)) {
          console.log(`✓ Parsed: ${item.filename}`);
          processedCount++;
        }
      } else {
        console.warn(`⚠️  File not found: ${item.filename}`);
      }
    }
    
    // Process identifier-based prompts (these are special SillyTavern prompts)
    for (const idPrompt of identifierPrompts) {
      let filePath;
      if (idPrompt.category) {
        // Prompt is in a category folder
        filePath = path.join(presetDir, idPrompt.category, idPrompt.filename);
      } else {
        // Prompt is at root level
        filePath = path.join(presetDir, idPrompt.filename);
      }
      
      if (fs.existsSync(filePath)) {
        if (processPromptFile(filePath, idPrompt.identifier)) {
          console.log(`✓ Parsed identifier prompt: ${idPrompt.identifier} (${idPrompt.filename})`);
          processedCount++;
        }
      } else {
        console.warn(`⚠️  Identifier prompt file not found: ${idPrompt.filename}`);
      }
    }
    
    // Process category prompts and their contents
    for (const category of metadata.categories) {
      const categoryDir = path.join(presetDir, category.folder);
      
      // Read category prompt from inline_instruction.md
      // Category prompts don't have YAML metadata, just content
      const inlineInstructionPath = path.join(categoryDir, 'inline_instruction.md');
      if (fs.existsSync(inlineInstructionPath)) {
        const content = fs.readFileSync(inlineInstructionPath, 'utf-8');
        
        // Extract content (inline_instruction.md files are pure content, no YAML)
        const contentMatch = content.match(/## Content\n\n([\s\S]*)/);
        let categoryContent = contentMatch ? contentMatch[1].trim() : content.trim();
        
        // Allow empty content for categories - some categories may have no inline instruction
        if (!categoryContent) {
          categoryContent = '';
        }
        
        // Create prompt object using metadata from reconstruction metadata
        // Category prompts need all these fields reconstructed
        const categoryPrompt = {
          identifier: category.identifier,
          name: category.name,
          role: 'system',
          content: categoryContent,
          enabled: true,
          system_prompt: true,
          marker: true
        };
        
        promptMap.set(category.identifier, categoryPrompt);
        console.log(`✓ Parsed category: ${category.folder}/inline_instruction.md`);
        processedCount++;
      } else {
        console.warn(`⚠️  Category file not found: ${category.folder}/inline_instruction.md`);
      }
      
      // Detect new prompts not in metadata
      const newPromptFiles = detectNewPromptsInCategory(categoryDir, category.prompts);
      
      // Add new prompts to the category
      for (const newFile of newPromptFiles) {
        const newDefaults = generatePromptDefaults(newFile, category.name);
        const filePath = path.join(categoryDir, newFile);
        
        // Try to read the file and extract content
        try {
          const fileContent = fs.readFileSync(filePath, 'utf-8');
          let finalPrompt;
          
          // Try to parse with full metadata first
          const prompt = markdownToPrompt(filePath);
          
          if (prompt) {
            // Use metadata from file if available, otherwise use defaults
            finalPrompt = {
              ...newDefaults,
              ...prompt,
              identifier: prompt.identifier || newDefaults.identifier
            };
          } else {
            // Fallback: extract content without requiring YAML metadata
            let extractedContent = fileContent;
            
            // Try to extract from "## Content" section if it exists
            const contentMatch = fileContent.match(/## Content\n\n([\s\S]*)/);
            if (contentMatch) {
              extractedContent = contentMatch[1].trim();
            } else {
              // Just use the entire file content as-is
              extractedContent = fileContent.trim();
            }
            
            // Create prompt with defaults and extracted content
            finalPrompt = {
              ...newDefaults,
              content: extractedContent
            };
            
            console.log(`⚡ Added new prompt (no metadata): ${category.folder}/${newFile}`);
          }
          
          promptMap.set(finalPrompt.identifier, finalPrompt);
          
          // Add to category.prompts array for ordering
          const maxPosition = category.prompts.length > 0 
            ? Math.max(...category.prompts.map(p => p.position_in_order))
            : category.position;
          
          category.prompts.push({
            identifier: finalPrompt.identifier,
            name: finalPrompt.name,
            filename: newFile,
            position_in_order: maxPosition + 1
          });
          
          if (prompt) {
            console.log(`✨ Added new prompt: ${category.folder}/${newFile}`);
          }
          processedCount++;
        } catch (error) {
          console.warn(`⚠️  Could not parse new prompt ${newFile}: ${error.message}`);
        }
      }
      
      // Read each prompt in the category (including newly added ones)
      for (const promptItem of category.prompts) {
        // Skip if we already processed this as a new prompt
        if (newPromptFiles.includes(promptItem.filename)) {
          continue;
        }
        
        const filePath = path.join(categoryDir, promptItem.filename);
        if (fs.existsSync(filePath)) {
          if (processPromptFile(filePath, promptItem.identifier)) {
            console.log(`✓ Parsed: ${category.folder}/${promptItem.filename}`);
            processedCount++;
          }
        } else {
          console.warn(`⚠️  File not found: ${category.folder}/${promptItem.filename}`);
        }
      }
    }
    
    // Build the prompts array from the map and apply enabled states
    const prompts = Array.from(promptMap.values()).map(prompt => {
      // Apply enabled state from metadata if available
      if (enabledStates[prompt.identifier] !== undefined) {
        return {
          ...prompt,
          enabled: enabledStates[prompt.identifier]
        };
      }
      return prompt;
    });
    
    // Reconstruct prompt_order array
    const promptOrder = [];
    
    // Helper to add items in order
    const addToOrder = (items) => {
      items.sort((a, b) => a.position_in_order - b.position_in_order);
      for (const item of items) {
        const prompt = promptMap.get(item.identifier);
        if (prompt) {
          promptOrder.push({
            identifier: item.identifier,
            enabled: prompt.enabled !== undefined ? prompt.enabled : true
          });
        }
      }
    };
    
    // Combine all items (categories and uncategorized) and sort by position
    const allItems = [
      ...metadata.categories.map(cat => ({
        ...cat,
        position_in_order: cat.position,
        isCategory: true
      })),
      ...metadata.uncategorized.map(item => ({
        ...item,
        isCategory: false
      }))
    ];
    
    allItems.sort((a, b) => a.position_in_order - b.position_in_order);
    
    // Build prompt_order maintaining original structure
    for (const item of allItems) {
      const prompt = promptMap.get(item.identifier);
      if (prompt) {
        // Use enabled state from metadata if available, otherwise from prompt, otherwise default to true
        const enabledState = enabledStates[item.identifier] !== undefined 
          ? enabledStates[item.identifier]
          : (prompt.enabled !== undefined ? prompt.enabled : true);
        
        promptOrder.push({
          identifier: item.identifier,
          enabled: enabledState
        });
        
        // If this is a category, add its prompts right after
        if (item.isCategory) {
          item.prompts.sort((a, b) => a.position_in_order - b.position_in_order);
          for (const subPrompt of item.prompts) {
            const subPromptData = promptMap.get(subPrompt.identifier);
            if (subPromptData) {
              // Use enabled state from metadata if available, otherwise from prompt, otherwise default to true
              const subEnabledState = enabledStates[subPrompt.identifier] !== undefined
                ? enabledStates[subPrompt.identifier]
                : (subPromptData.enabled !== undefined ? subPromptData.enabled : true);
              
              promptOrder.push({
                identifier: subPrompt.identifier,
                enabled: subEnabledState
              });
            }
          }
        }
      }
    }
    
    // Create the preset object
    const preset = {
      prompts: prompts,
      prompt_order: [
        {
          character_id: metadata.character_id,
          order: promptOrder
        }
      ]
    };
    
    // Create reconstructed directory
    if (!fs.existsSync(RECONSTRUCTED_DIR)) {
      fs.mkdirSync(RECONSTRUCTED_DIR, { recursive: true });
    }
    
    // Write the reconstructed JSON
    const outputPath = path.join(RECONSTRUCTED_DIR, `${presetName}.json`);
    fs.writeFileSync(outputPath, JSON.stringify(preset, null, 4), 'utf-8');
    
    console.log(`\n✅ Successfully reconstructed preset:`);
    console.log(`   - ${prompts.length} total prompts`);
    console.log(`   - ${promptOrder.length} items in prompt_order`);
    console.log(`   - ${metadata.categories.length} categories with inline instructions`);
    console.log(`📦 Saved to: ${outputPath}`);
    
    return outputPath;
    
  } catch (error) {
    console.error('Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Main execution
console.log('🔧 PromptZipper - Reconstruct SillyTavern Presets from Markdown\n');

reconstructPreset(PRESET_NAME);
