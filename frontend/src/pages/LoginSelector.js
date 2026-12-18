import React from 'react';
import {
  Container,
  Paper,
  Button,
  Typography,
  Box,
  Grid
} from '@mui/material';
import { AdminPanelSettings, Business } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';

const LoginSelector = () => {
  const navigate = useNavigate();

  return (
    <Box sx={{ 
      minHeight: '100vh', 
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: 2
    }}>
      <Container component="main" maxWidth="lg">
        <Box textAlign="center" mb={6}>
          <Typography component="h1" variant="h2" sx={{ fontWeight: 800, color: 'white', mb: 2, textShadow: '0 2px 4px rgba(0,0,0,0.3)' }}>
            📄 Document Management
          </Typography>
          <Typography variant="h5" sx={{ color: 'white', fontWeight: 400, opacity: 0.95, textShadow: '0 1px 2px rgba(0,0,0,0.2)' }}>
            Choose your access portal
          </Typography>
        </Box>
        
        <Grid container spacing={4} justifyContent="center">
          <Grid item xs={12} md={5}>
            <Paper 
              elevation={0}
              sx={{ 
                padding: 6, 
                textAlign: 'center',
                cursor: 'pointer',
                borderRadius: 4,
                background: 'rgba(255,255,255,0.95)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.2)',
                transition: 'all 0.3s ease',
                '&:hover': { 
                  transform: 'translateY(-8px)',
                  boxShadow: '0 25px 50px -12px rgb(0 0 0 / 0.25)'
                }
              }}
              onClick={() => navigate('/admin-login')}
            >
              <Box
                sx={{
                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  borderRadius: '50%',
                  width: 80,
                  height: 80,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  mx: 'auto',
                  mb: 3
                }}
              >
                <AdminPanelSettings sx={{ fontSize: 40, color: 'white' }} />
              </Box>
              <Typography variant="h4" sx={{ fontWeight: 700, mb: 2, color: 'text.primary' }}>
                Admin Portal
              </Typography>
              <Typography variant="body1" sx={{ mb: 4, lineHeight: 1.6, color: 'text.secondary' }}>
                System administration and company management dashboard
              </Typography>
              <Button 
                variant="contained" 
                fullWidth
                sx={{ 
                  py: 1.5,
                  background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
                  borderRadius: 2,
                  fontWeight: 600,
                  fontSize: '1rem'
                }}
              >
                Admin Access
              </Button>
            </Paper>
          </Grid>
          
          <Grid item xs={12} md={5}>
            <Paper 
              elevation={0}
              sx={{ 
                padding: 6, 
                textAlign: 'center',
                cursor: 'pointer',
                borderRadius: 4,
                background: 'rgba(255,255,255,0.95)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.2)',
                transition: 'all 0.3s ease',
                '&:hover': { 
                  transform: 'translateY(-8px)',
                  boxShadow: '0 25px 50px -12px rgb(0 0 0 / 0.25)'
                }
              }}
              onClick={() => navigate('/user-login')}
            >
              <Box
                sx={{
                  background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                  borderRadius: '50%',
                  width: 80,
                  height: 80,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  mx: 'auto',
                  mb: 3
                }}
              >
                <Business sx={{ fontSize: 40, color: 'white' }} />
              </Box>
              <Typography variant="h4" sx={{ fontWeight: 700, mb: 2, color: 'text.primary' }}>
                User Portal
              </Typography>
              <Typography variant="body1" sx={{ mb: 4, lineHeight: 1.6, color: 'text.secondary' }}>
                Document management for managers and team members
              </Typography>
              <Button 
                variant="contained" 
                fullWidth
                sx={{ 
                  py: 1.5,
                  background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                  borderRadius: 2,
                  fontWeight: 600,
                  fontSize: '1rem'
                }}
              >
                User Access
              </Button>
            </Paper>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default LoginSelector;