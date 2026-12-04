using ClaudeWeb.Services.Logging;
using Microsoft.Extensions.DependencyInjection;

namespace ClaudeWeb.Services.Ideas;

/// <summary>DI registration for the elaborate ideas module (openspec elaborate-ideas),
/// per plans/INTEGRATION.md: one extension class per module, called from
/// <c>EmbeddedApi</c>. The explicit factory keeps the store's test-only directory
/// override null in production.</summary>
public static class ElaborateModuleExtensions
{
    public static IServiceCollection AddElaborateIdeasModule(this IServiceCollection services)
    {
        services.AddSingleton<ElaborateIdeaStore>(sp => new ElaborateIdeaStore(sp.GetRequiredService<Logger>()));
        return services;
    }
}
