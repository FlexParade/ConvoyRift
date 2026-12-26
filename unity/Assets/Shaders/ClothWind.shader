// Convoy Rift - cloth / banner / cape wind sway for champion cloth and base banners.
Shader "ConvoyRift/ClothWind"
{
    Properties
    {
        _MainTex ("Albedo (sRGB)", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _WindStrength ("Wind Strength", Range(0, 1)) = 0.08
        _WindSpeed ("Wind Speed", Range(0, 10)) = 2.2
        _AnchorHeight ("Anchored Height (top stays fixed)", Float) = 1.9
        _Flutter ("Flutter", Range(0, 1)) = 0.35
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" }
        Cull Off
        LOD 100

        CGPROGRAM
        #pragma surface surf Lambert vertex:vert addshadow
        #pragma target 3.0

        sampler2D _MainTex;
        fixed4 _Color;
        float _WindStrength;
        float _WindSpeed;
        float _AnchorHeight;
        float _Flutter;

        struct Input
        {
            float2 uv_MainTex;
        };

        void vert (inout appdata_full v)
        {
            float3 worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
            // Cloth hangs from the top: lower vertices swing more.
            float free = saturate(1.0 - v.vertex.y / max(_AnchorHeight, 0.001));
            float t = _Time.y * _WindSpeed;
            float wave = sin(t + worldPos.z * 1.3 + v.vertex.y * 2.0);
            float flutter = sin(t * 3.7 + worldPos.x * 4.0) * _Flutter;
            float3 offset = float3(wave + flutter, 0, (wave * 0.5 + flutter * 0.6)) * _WindStrength * free;
            v.vertex.xyz += mul((float3x3)unity_WorldToObject, offset);
        }

        void surf (Input IN, inout SurfaceOutput o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            o.Albedo = c.rgb;
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
