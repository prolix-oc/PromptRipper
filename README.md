# PromptRipper

A Node.js utility that extracts prompts from SillyTavern chat completion preset JSON files and saves them as individual Markdown files.

## Features

- Extracts all prompts with content from SillyTavern preset files
- Supports NemoPresetExt category organization (em dash `━` prompts)
- Automatically creates folders for categorized prompts
- Saves each prompt as a formatted Markdown file
- Sanitizes folder and file names (removes emojis and non-Latin characters)
- Includes **all** prompt metadata in YAML format for easy reconstruction
- Enables reverse "zipping" operation - reconstruct JSON from Markdown files
- Organizes output by preset name (supports multiple preset extractions)

## Installation

No external dependencies needed! This utility uses only Node.js built-in modules.

```bash
# Clone or download this project
cd PromptRipper

# No npm install required - ready to use!
```

## Usage

### Ripping (Extract JSON to Markdown)

1. Place your SillyTavern preset JSON file in the project directory
2. Run the ripper:

```bash
# Using the default file (Default.json)
npm rip

# Or specify a custom file
npm rip "MyPreset.json"

# Or directly with node
node rip.js "MyPreset.json"
```

3. Find your extracted prompts in the `output/PresetName/` directory (e.g., `output/Default/`)

### Zipping (Reconstruct Markdown to JSON)

1. Edit your markdown files in the `output/PresetName/` directory
2. Make sure the YAML metadata remains intact
3. Run the zipper:

```bash
# Using the default preset (Default)
npm run zip

# Or specify a custom preset name
npm run zip Default

# Or directly with node
node zip.js "MyPreset"
```

4. Find your reconstructed preset in the `reconstructed/` directory

**Note:** The preset name should match the folder name in `output/`, not the filename. For example, if you ripped `MyPreset.json`, use `npm run zip MyPreset`.

#### 🆕 Auto-Detection of New Prompts

The zipper now automatically detects and adds new prompts that you've created in category folders:

- **Add new prompts**: Simply create new `.md` files in any category folder
- **Automatic UUID generation**: New prompts get unique identifiers automatically
- **Smart placement**: New prompts are added at the end of their category
- **Sane defaults**: Missing metadata fields are filled with sensible defaults

**Default values for new prompts:**
- `role`: "system"
- `enabled`: true
- `system_prompt`: false
- `marker`: false
- `injection_position`: 0
- `injection_depth`: 4
- `forbid_overrides`: false
- `injection_order`: 100
- `injection_trigger`: []

You can override these defaults by including metadata in your new prompt's YAML block. If a field is present in the YAML, it will be used instead of the default.

**Example workflow:**
1. Create `output/MyPreset/Core_Instructions/New_Feature.md`
2. Add your prompt content (YAML metadata is optional)
3. Run `npm run zip MyPreset`
4. The new prompt is automatically included with a unique UUID!

## How It Works

### Basic Extraction

The utility reads the `prompts` array from your preset file and creates a Markdown file for each prompt that has content.

### Category Support (NemoPresetExt)

When the utility encounters a prompt with a name starting with `━` (em dash):
- It creates a new folder for that category
- Removes emojis and non-Latin alphanumeric characters from the folder name
- All subsequent prompts are saved into that category folder
- Continues until another `━` category is found or the end of prompts

### Example Structure

```
output/
└── Default/                    # Preset name from filename
    ├── Main_Prompt.md
    ├── Auxiliary_Prompt.md
    └── My_Category/            # NemoPresetExt category
        ├── Prompt_1.md
        └── Prompt_2.md
```

If you extract multiple presets, each will have its own folder:
```
output/
├── Default/
│   ├── Main_Prompt.md
│   └── ...
└── MyCustomPreset/
    ├── Main_Prompt.md
    └── ...
```

### Markdown File Format

Each Markdown file includes:
- Prompt name as heading
- **Complete metadata in YAML format** (for reconstruction)
- Full prompt content

Example:
````markdown
# Main Prompt

```yaml
# Prompt Metadata (for reconstruction)
identifier: "main"
name: "Main Prompt"
role: "system"
system_prompt: true
injection_position: 0
injection_depth: 4
forbid_overrides: false
```

---

## Content

Write {{char}}'s next reply in a fictional chat...
````

**Why YAML format?**
- All fields are preserved exactly as they appear in the JSON
- Easy to parse for the reverse "zipping" operation
- Human-readable and editable
- Enables round-trip conversion (JSON → MD → JSON)

## Command-Line Arguments

Both the ripper and zipper now support command-line arguments for specifying files/presets:

**Ripper:**
```bash
node rip.js "PresetFile.json"
npm run rip.js "PresetName"
```

**Zipper:**
```bash
node zip.js "PresetName"
# or alternatively
npm run zip "PresetName"
```

If no argument is provided, both default to `Default` (looking for `Default.json` or the `Default` folder respectively).

## Output

The script provides console feedback:
- Category creation notifications
- Each saved prompt file
- Summary with total prompts extracted

## Workflow Example

1. **Rip**: Extract prompts from `Default.json` → Get editable Markdown files in `output/Default/`
2. **Edit**: Modify prompt content, add new prompts, organize into categories
3. **Zip**: Reconstruct back to JSON → Get `reconstructed/Default.json`
4. **Share**: Import the reconstructed preset into SillyTavern

## Notes

- Marker prompts (without content) are automatically skipped during ripping
- Em-dashed category prompts are not saved as files (they're folder markers)
- Empty or invalid prompt names get default names
- The script handles errors gracefully with helpful messages
- All prompt metadata is preserved in YAML format for perfect round-trip conversion
- The zipper only reconstructs the `prompts` array (other preset settings would need separate preservation)
- **New prompts** added to category folders are automatically detected and included during zipping
- Prompt titles are derived from filenames (with underscores converted to spaces)

## Future Features

- **Full Preset Reconstruction**: Include all preset settings (temperature, max_tokens, etc.), not just prompts
- **Batch Processing**: Process multiple preset files at once
- **Validation**: Check for missing or invalid fields before reconstruction

## License

MIT
