using ClaudeWeb.Services.Logging;
using Microsoft.Extensions.DependencyInjection;

namespace ClaudeWeb.Services.Visualizations;

public static class VisualizationsModuleExtensions
{
    /// <summary>The Visualizations store (openspec visualizations-tab): the Management tab's
    /// pages, read and written by the arch's visualization tools and the dashboard alike.</summary>
    public static IServiceCollection AddVisualizationsModule(this IServiceCollection services)
    {
        services.AddSingleton<VisualizationStore>(sp => new VisualizationStore(sp.GetRequiredService<Logger>()));
        return services;
    }
}
