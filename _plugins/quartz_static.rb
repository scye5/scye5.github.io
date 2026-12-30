# Quartz already bundles its own JS. Terser cannot parse all of its modules.
Jekyll::Hooks.register :site, :pre_render do |site|
  site.static_files.map! do |file|
    if file.relative_path.start_with?("/notes/") && file.extname == ".js"
      Jekyll::StaticFile.new(site, site.source, File.dirname(file.relative_path), File.basename(file.path))
    else
      file
    end
  end
end
