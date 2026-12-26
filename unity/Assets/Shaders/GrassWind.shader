// Convoy Rift - stealth grass / bush wind sway. Works in Built-in RP and URP (unlit textured).
Shader "ConvoyRift/GrassWind"
{
    Properties
    {
        _MainTex ("Albedo (sRGB)", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _WindStrength ("Wind Strength", Range(0, 1)) = 0.12
        _WindSpeed ("Wind Speed", Range(0, 10)) = 1.6
        _WindDirection ("Wind Direction (XZ)", Vector) = (1, 0, 0.35, 0)
        _Rustle ("Rustle Amount (walk-through)", Range(0, 2)) = 0
        _HeightScale ("Height For Sway Weight", Float) = 1.4
        _Shadow ("Stealth Shadow", Range(0, 1)) = 0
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
        float4 _WindDirection;
        float _Rustle;
        float _HeightScale;
        float _Shadow;

        struct Input
        {
            float2 uv_MainTex;
        };

        void vert (inout appdata_full v)
        {
            float3 worldPos = mul(unity_ObjectToWorld, v.vertex).xyz;
            float weight = saturate(v.vertex.y / max(_HeightScale, 0.001));
            weight *= weight;
            float phase = _Time.y * _WindSpeed + worldPos.x * 0.35 + worldPos.z * 0.27;
            float sway = sin(phase) * 0.7 + sin(phase * 2.3 + 1.7) * 0.3;
            float rustle = sin(_Time.y * 14.0 + worldPos.x * 3.1) * _Rustle;
            float2 dir = normalize(_WindDirection.xz + float2(0.0001, 0.0001));
            float amount = (sway * _WindStrength + rustle * 0.25) * weight;
            float3 offset = float3(dir.x, 0, dir.y) * amount;
            float3 localOffset = mul((float3x3)unity_WorldToObject, offset);
            v.vertex.xyz += localOffset;
        }

        void surf (Input IN, inout SurfaceOutput o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            o.Albedo = c.rgb * (1.0 - 0.35 * _Shadow);
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
