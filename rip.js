import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Get input file from command line argument or use default
const INPUT_FILE = process.argv[2] || 'Default.json';

/**
 * Sanitize a string to create a valid folder name
 * Removes emojis and non-Latin alphanumeric characters
 */
function sanitizeFolderName(name) {
  // Remove em dash at the beginning
  let sanitized = name.replace(/^━\s*/, '');
  
  // Remove emojis (Unicode ranges for common emojis)
  sanitized = sanitized.replace(/[\u{1F600}-\u{1F64F}]/gu, ''); // Emoticons
  sanitized = sanitized.replace(/[\u{1F300}-\u{1F5FF}]/gu, ''); // Misc Symbols and Pictographs
  sanitized = sanitized.replace(/[\u{1F680}-\u{1F6FF}]/gu, ''); // Transport and Map
  sanitized = sanitized.replace(/[\u{1F700}-\u{1F77F}]/gu, ''); // Alchemical Symbols
  sanitized = sanitized.replace(/[\u{1F780}-\u{1F7FF}]/gu, ''); // Geometric Shapes Extended
  sanitized = sanitized.replace(/[\u{1F800}-\u{1F8FF}]/gu, ''); // Supplemental Arrows-C
  sanitized = sanitized.replace(/[\u{1F900}-\u{1F9FF}]/gu, ''); // Supplemental Symbols and Pictographs
  sanitized = sanitized.replace(/[\u{1FA00}-\u{1FA6F}]/gu, ''); // Chess Symbols
  sanitized = sanitized.replace(/[\u{1FA70}-\u{1FAFF}]/gu, ''); // Symbols and Pictographs Extended-A
  sanitized = sanitized.replace(/[\u{2600}-\u{26FF}]/gu, '');   // Misc symbols
  sanitized = sanitized.replace(/[\u{2700}-\u{27BF}]/gu, '');   // Dingbats
  
  // Keep only Latin alphanumerics, spaces, hyphens, and underscores
  sanitized = sanitized.replace(/[^a-zA-Z0-9\s\-_]/g, '');
  
  // Replace multiple spaces with single space and trim
  sanitized = sanitized.replace(/\s+/g, ' ').trim();
  
  // Replace spaces with underscores for folder name
  sanitized = sanitized.replace(/\s/g, '_');
  
  // If empty after sanitization, use a default name
  return sanitized || 'Uncategorized';
}

/**
 * Sanitize a string to create a valid filename
 */
function sanitizeFileName(name) {
  // Remove characters that aren't allowed in filenames
  let sanitized = name.replace(/[<>:"/\\|?*]/g, '');
  
  // Replace spaces and other whitespace with underscores
  sanitized = sanitized.replace(/\s+/g, '_');
  
  return sanitized || 'Unnamed';
}

/**
 * Check if a prompt name starts with an em dash (━)
 */
function isCategory(name) {
  return name.startsWith('━');
}

/**
 * Create a prompt lookup map for quick access by identifier
 */
function createPromptMap(prompts) {
  const map = new Map();
  prompts.forEach(prompt => {
    if (prompt.identifier) {
      map.set(prompt.identifier, prompt);
    }
  });
  return map;
}

/**
 * Extract prompts from the preset and save them as Markdown files
 */
function extractPrompts(presetPath) {
  try {
    // Read the preset file
    const presetContent = fs.readFileSync(presetPath, 'utf-8');
    const preset = JSON.parse(presetContent);
    
    // Check if prompts array exists
    if (!preset.prompts || !Array.isArray(preset.prompts)) {
      console.error('No prompts array found in the preset file.');
      return;
    }
    
    // Get preset name from filename (without .json extension)
    const presetName = path.basename(presetPath, '.json');
    const OUTPUT_DIR = path.join('output', presetName);
    
    // Create output directory
    if (!fs.existsSync(OUTPUT_DIR)) {
      fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    }
    
    // Create prompt lookup map
    const promptMap = createPromptMap(preset.prompts);
    
    // Get the prompt_order for the default character (100001 for Lucid Loom)
    const promptOrderConfig = preset.prompt_order?.find(po => po.character_id === 100001);
    if (!promptOrderConfig) {
      console.error('No prompt_order configuration found for character_id 100001');
      return;
    }
    
    const promptOrder = promptOrderConfig.order;
    
    // Metadata for reconstruction
    const reconstructionMetadata = {
      character_id: promptOrderConfig.character_id,
      categories: [],
      uncategorized: [],
      enabled_states: {}, // Track enabled states from prompt_order
      identifier_prompts: [] // Track special identifier-based prompts
    };
    
    let currentCategory = null;
    let currentCategoryPath = OUTPUT_DIR;
    let currentCategoryData = null;
    let promptCount = 0;
    let categoryCount = 0;
    
    console.log(`Processing ${promptOrder.length} prompts from prompt_order...\n`);
    
    // Process prompts in the order they appear in prompt_order
    promptOrder.forEach((orderItem, orderIndex) => {
      const prompt = promptMap.get(orderItem.identifier);
      
      if (!prompt) {
        // This might be a marker or special identifier
        return;
      }
      
      // Track the enabled state from prompt_order (this overrides the prompt's own enabled state)
      if (orderItem.enabled !== undefined) {
        reconstructionMetadata.enabled_states[orderItem.identifier] = orderItem.enabled;
      }
      
      const promptName = prompt.name || `Prompt_${orderIndex + 1}`;
      
      // Check if this is a category prompt
      if (isCategory(promptName)) {
        // Save previous category data if exists
        if (currentCategoryData) {
          reconstructionMetadata.categories.push(currentCategoryData);
        }
        
        // Start new category
        currentCategory = sanitizeFolderName(promptName);
        currentCategoryPath = path.join(OUTPUT_DIR, currentCategory);
        
        currentCategoryData = {
          name: promptName,
          folder: currentCategory,
          identifier: prompt.identifier,
          position: orderIndex,
          prompts: []
        };
        
        // Create category directory
        if (!fs.existsSync(currentCategoryPath)) {
          fs.mkdirSync(currentCategoryPath, { recursive: true });
          console.log(`📁 Created category: ${currentCategory}`);
        }
        
        // Save category prompt content as inline_instruction.md
        // Always write the file, even if content is empty
        let categoryContent = `# ${promptName}\n\n`;
        categoryContent += `\`\`\`yaml\n`;
        categoryContent += `# Category Prompt Metadata\n`;
        categoryContent += `identifier: "${prompt.identifier}"\n`;
        categoryContent += `name: "${prompt.name}"\n`;
        categoryContent += `position_in_order: ${orderIndex}\n`;
        if (prompt.role !== undefined) {
          categoryContent += `role: "${prompt.role}"\n`;
        }
        if (prompt.system_prompt !== undefined) {
          categoryContent += `system_prompt: ${prompt.system_prompt}\n`;
        }
        categoryContent += `\`\`\`\n\n`;
        categoryContent += `---\n\n`;
        categoryContent += `## Content\n\n`;
        // Allow empty content - some categories may have no inline instruction
        categoryContent += `${prompt.content || ''}\n`;
        
        const categoryFilePath = path.join(currentCategoryPath, 'inline_instruction.md');
        fs.writeFileSync(categoryFilePath, categoryContent, 'utf-8');
        console.log(`  ✓ Saved category instruction: ${currentCategory}/inline_instruction.md`);
        
        categoryCount++;
        return;
      }
      
      // Skip prompts without content (markers)
      if (prompt.marker || !prompt.content) {
        return;
      }
      
      // Create markdown content with ALL fields for reverse operation
      let markdownContent = `# ${promptName}\n\n`;
      
      // Add complete metadata section in YAML-like format for easy parsing
      markdownContent += `\`\`\`yaml\n`;
      markdownContent += `# Prompt Metadata (for reconstruction)\n`;
      
      // Add all fields present in the prompt object
      if (prompt.identifier !== undefined) {
        markdownContent += `identifier: "${prompt.identifier}"\n`;
      }
      if (prompt.name !== undefined) {
        markdownContent += `name: "${prompt.name}"\n`;
      }
      if (prompt.role !== undefined) {
        markdownContent += `role: "${prompt.role}"\n`;
      }
      if (prompt.system_prompt !== undefined) {
        markdownContent += `system_prompt: ${prompt.system_prompt}\n`;
      }
      if (prompt.marker !== undefined) {
        markdownContent += `marker: ${prompt.marker}\n`;
      }
      // Use enabled state from prompt_order if available, otherwise from prompt itself
      const enabledState = reconstructionMetadata.enabled_states[prompt.identifier] !== undefined 
        ? reconstructionMetadata.enabled_states[prompt.identifier] 
        : prompt.enabled;
      
      if (enabledState !== undefined) {
        markdownContent += `enabled: ${enabledState}\n`;
      }
      if (prompt.injection_position !== undefined) {
        markdownContent += `injection_position: ${prompt.injection_position}\n`;
      }
      if (prompt.injection_depth !== undefined) {
        markdownContent += `injection_depth: ${prompt.injection_depth}\n`;
      }
      if (prompt.forbid_overrides !== undefined) {
        markdownContent += `forbid_overrides: ${prompt.forbid_overrides}\n`;
      }
      if (prompt.injection_order !== undefined) {
        markdownContent += `injection_order: ${prompt.injection_order}\n`;
      }
      if (prompt.injection_trigger !== undefined) {
        markdownContent += `injection_trigger: ${JSON.stringify(prompt.injection_trigger)}\n`;
      }
      
      markdownContent += `\`\`\`\n\n`;
      markdownContent += `---\n\n`;
      markdownContent += `## Content\n\n`;
      markdownContent += `${prompt.content}\n`;
      
      // Create filename
      const fileName = `${sanitizeFileName(promptName)}.md`;
      const filePath = path.join(currentCategoryPath, fileName);
      
      // Write the file
      fs.writeFileSync(filePath, markdownContent, 'utf-8');
      
      const relativePath = path.relative(OUTPUT_DIR, filePath);
      console.log(`  ✓ Saved: ${relativePath}`);
      
      // Check if this is a special identifier-based prompt
      const reservedIdentifiers = ['nsfw', 'main', 'enhanceDefinitions', 'jailbreak', 
                                   'worldInfoBefore', 'worldInfoAfter', 'charDescription', 
                                   'charPersonality', 'personaDescription', 'scenario', 
                                   'dialogueExamples', 'chatHistory'];
      
      const isReservedIdentifier = reservedIdentifiers.includes(prompt.identifier);
      
      // Track in metadata
      if (currentCategoryData) {
        currentCategoryData.prompts.push({
          identifier: prompt.identifier,
          name: promptName,
          filename: fileName,
          position_in_order: orderIndex,
          is_identifier_prompt: isReservedIdentifier
        });
      } else {
        reconstructionMetadata.uncategorized.push({
          identifier: prompt.identifier,
          name: promptName,
          filename: fileName,
          position_in_order: orderIndex,
          is_identifier_prompt: isReservedIdentifier
        });
      }
      
      // Also track identifier-based prompts separately for easier reconstruction
      if (isReservedIdentifier) {
        reconstructionMetadata.identifier_prompts.push({
          identifier: prompt.identifier,
          name: promptName,
          filename: fileName,
          category: currentCategory || null,
          position_in_order: orderIndex
        });
      }
      
      promptCount++;
    });
    
    // Save last category if exists
    if (currentCategoryData) {
      reconstructionMetadata.categories.push(currentCategoryData);
    }
    
    // Save reconstruction metadata
    const metadataPath = path.join(OUTPUT_DIR, 'reconstruction_metadata.json');
    fs.writeFileSync(metadataPath, JSON.stringify(reconstructionMetadata, null, 2), 'utf-8');
    console.log(`\n📋 Saved reconstruction metadata: reconstruction_metadata.json`);
    
    console.log(`\n✅ Successfully extracted:`);
    console.log(`   - ${categoryCount} categories`);
    console.log(`   - ${promptCount} prompts`);
    console.log(`   Output: ${OUTPUT_DIR}/`);
    
  } catch (error) {
    if (error.code === 'ENOENT') {
      console.error(`Error: Could not find file "${presetPath}"`);
    } else if (error instanceof SyntaxError) {
      console.error('Error: Invalid JSON in preset file');
    } else {
      console.error('Error:', error.message);
    }
    process.exit(1);
  }
}

// Main execution
console.log('🔧 PromptRipper - SillyTavern Preset Extractor\n');

const inputPath = path.join(__dirname, INPUT_FILE);

if (!fs.existsSync(inputPath)) {
  console.error(`Error: ${INPUT_FILE} not found in the current directory.`);
  console.log(`Please place your SillyTavern preset file as "${INPUT_FILE}" in the same directory as this script.`);
  process.exit(1);
}

extractPrompts(inputPath);
